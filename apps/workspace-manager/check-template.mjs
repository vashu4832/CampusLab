import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { promisify } from "node:util";
import { setTimeout as delay } from "node:timers/promises";
import process from "node:process";
import { sandboxLimits } from "@campuslab/worker-runtime/sandbox";

const exec = promisify(execFile);
const name = "campuslab-desktop-probe-" + randomUUID();
const docker = async (...args) =>
  (
    await exec("docker", args, { timeout: 90000, windowsHide: true })
  ).stdout.trim();
const image = "campuslab-desktop-theia:1";
const probe = `
const http=require("node:http");
const request=http.get({socketPath:"/run/campuslab/ide.sock",path:"/",timeout:4000}, res=>{
  let html="";res.on("data",chunk=>html+=chunk);res.on("end",()=>process.exit(res.statusCode===200&&html.toLowerCase().includes("<html")?0:1))
});
request.on("timeout",()=>request.destroy());request.on("error",()=>process.exit(1));
`;
const id = await docker(
  "run",
  "--detach",
  "--name",
  name,
  "--label",
  "campuslab.desktop.probe=" + name,
  ...sandboxLimits,
  "--tmpfs",
  "/run/campuslab:rw,nosuid,nodev,noexec,size=1m,mode=1777",
  image,
);
try {
  const [info] = JSON.parse(await docker("inspect", id));
  assert.equal(info.HostConfig.NetworkMode, "none");
  assert.equal(info.HostConfig.ReadonlyRootfs, true);
  assert.equal(info.HostConfig.Privileged, false);
  assert.deepEqual(info.HostConfig.CapDrop, ["ALL"]);
  assert.equal(info.HostConfig.Memory, 768 * 1024 * 1024);
  assert.equal(info.HostConfig.PidsLimit, 160);
  assert.equal(info.HostConfig.NanoCpus, 1000000000);
  assert.match(info.HostConfig.Tmpfs["/home/project"], /size=64m/);
  assert.equal(
    await docker(
      "exec",
      id,
      "node",
      "-e",
      'const n=require("os").networkInterfaces();process.stdout.write(String(Object.values(n).flat().every(x=>x.internal)))',
    ),
    "true",
  );
  assert.equal((await docker("exec", id, "id", "-u")) === "0", false);
  await docker(
    "exec",
    id,
    "sh",
    "-ec",
    'for tool in gcc g++ java javac python3 sqlite3 php node; do command -v "$tool"; done',
  );
  await docker("exec", id, "node", "/opt/campuslab/templates.mjs", "--check");
  let ready = false;
  for (let attempt = 0; attempt < 45; attempt++) {
    try {
      await docker("exec", id, "node", "-e", probe);
      ready = true;
      break;
    } catch {
      if (
        (await docker("inspect", "--format", "{{.State.Running}}", id)) !==
        "true"
      )
        break;
      await delay(2000);
    }
  }
  if (!ready)
    throw Error(
      "Theia did not serve its page through the private socket: " +
        (await docker("logs", "--tail", "8", id)),
    );
  process.stdout.write(
    "Theia browser, course runtimes and restricted container configuration verified.\n",
  );
} finally {
  // This is the immutable container ID returned by this run, even if a name is reused.
  await docker("rm", "--force", id);
}

