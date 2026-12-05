import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { sandboxLimits } from "@campuslab/worker-runtime/sandbox";
const commands: Record<string, string> = {
  C: "gcc main.c -o /tmp/program && exec /tmp/program",
  CPP: "g++ main.cpp -o /tmp/program && exec /tmp/program",
  JAVA: "exec java Main.java",
  PYTHON: "exec python3 main.py",
  SQL: "exec sqlite3 -batch -init query.sql :memory:",
  WEB: "exec node app.js",
  PHP: "exec php index.php",
};
function docker(args: string[], input = "", timeout = 30000) {
  return new Promise<{
    stdout: string;
    stderr: string;
    code: number | string | null;
  }>((resolve, reject) => {
    const child = execFile(
      "docker",
      args,
      { timeout, maxBuffer: 65536, windowsHide: true, encoding: "utf8" },
      (err, stdout, stderr) => {
        if (err?.code === "ENOENT") return reject(Error("Docker unavailable"));
        resolve({
          stdout,
          stderr,
          code: err ? (err.killed ? "TIMEOUT" : (err.code ?? "ERROR")) : 0,
        });
      },
    );
    child.stdin?.on("error", () => {});
    child.stdin?.end(input);
  });
}
const extract = `const fs=require("node:fs"),path=require("node:path");let b="";process.stdin.on("data",d=>b+=d);process.stdin.on("end",()=>{const snap=JSON.parse(b);if(snap.format!=="campuslab-workspace-v1"||snap.files.length>512)throw Error("snapshot");for(const f of snap.files){const target=path.resolve("/home/project",f.path);if(!target.startsWith("/home/project/")||f.path.split("/").includes(".."))throw Error("path");fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,Buffer.from(f.data,"base64"),{flag:"wx"})}})`;
export async function evaluate(
  runtime: string,
  archive: string,
  test: { name: string; input: string; expected: string; marks: number },
) {
  const command = commands[runtime];
  if (!command) throw Error("Unknown runtime");
  const name = "campuslab-desktop-grade-" + randomUUID();
  const started = await docker([
    "run",
    "-d",
    "--rm",
    "--init",
    "--name",
    name,
    "--label",
    "campuslab.desktop.evaluation=true",
    ...sandboxLimits,
    "--workdir",
    "/home/project",
    "--entrypoint",
    "sleep",
    "campuslab-desktop-theia:1",
    "60",
  ]);
  const id = started.stdout.trim();
  if (started.code !== 0 || !/^[a-f0-9]{64}$/.test(id))
    throw Error("Evaluation runtime unavailable");
  try {
    if (
      (await docker(["exec", "-i", id, "node", "-e", extract], archive))
        .code !== 0
    )
      throw Error("Unable to stage snapshot");
    const start = Date.now();
    const result = await docker(
      ["exec", "-i", id, "sh", "-c", command],
      test.input,
      10000,
    );
    const elapsedMs = Date.now() - start,
      metrics = await docker(["exec", id, "cat", "/sys/fs/cgroup/memory.peak"]);
    const normalize = (s: string) => s.replace(/\r\n/g, "\n").trimEnd();
    const passed =
      result.code === 0 &&
      normalize(result.stdout) === normalize(test.expected);
    return {
      name: test.name,
      passed,
      awarded: passed ? test.marks : 0,
      maximum: test.marks,
      elapsedMs,
      peakBytes: metrics.code === 0 ? Number(metrics.stdout) : null,
      output: result.stdout.slice(0, 4096),
      error:
        result.code === "TIMEOUT"
          ? "Execution timed out"
          : result.stderr.slice(0, 4096),
    };
  } finally {
    await removeContainer(id);
  }
}

async function removeContainer(id: string) {
  const removed = await docker(["rm", "-f", id]);
  if (removed.code !== 0 && !removed.stderr.includes("No such container"))
    throw Error("Cleanup pending");
}
