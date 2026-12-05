import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { sandboxLimits } from "@campuslab/worker-runtime/sandbox";
const exec = promisify(execFile);
export const docker = async (...args: string[]) =>
  (
    await exec("docker", args, {
      windowsHide: true,
      timeout: 45000,
      maxBuffer: 12 * 1024 * 1024,
    })
  ).stdout.trim();
const label = "campuslab.desktop.workspace";
const gatewayImage =
  process.env.CAMPUSLAB_GATEWAY_IMAGE_ID ?? "campuslab-desktop-gateway:1";
if (
  process.env.CAMPUSLAB_GATEWAY_IMAGE_ID &&
  !/^sha256:[a-f0-9]{64}$/.test(gatewayImage)
)
  throw Error(
    "CAMPUSLAB_GATEWAY_IMAGE_ID must identify an immutable local image",
  );
export const names = (id: string) => ({
  ide: "campuslab-desktop-ide-" + id,
  gate: "campuslab-desktop-gate-" + id,
  volume: "campuslab-desktop-socket-" + id,
});
async function inspect(kind: "container" | "volume", name: string, id: string) {
  let raw: string;
  try {
    raw = await docker(kind, "inspect", name);
  } catch (e) {
    if (
      /no such (container|volume|object)/i.test(
        String((e as { stderr?: string }).stderr),
      )
    )
      return null;
    throw e;
  }
  const info = JSON.parse(raw)[0];
  if ((info.Config?.Labels ?? info.Labels)?.[label] !== id)
    throw Error("Resource ownership mismatch");
  return info;
}
export async function provision(id: string, port: number, runtime: string) {
  const n = names(id),
    owner = label + "=" + id;
  if (!(await inspect("volume", n.volume, id)))
    await docker("volume", "create", "--label", owner, n.volume);
  const ide = await inspect("container", n.ide, id);
  if (!ide)
    await docker(
      "run",
      "-d",
      "--init",
      "--name",
      n.ide,
      "--label",
      owner,
      ...sandboxLimits,
      "-e",
      "WORKSPACE_RUNTIME=" + runtime,
      "--mount",
      "type=volume,src=" + n.volume + ",dst=/run/campuslab",
      "campuslab-desktop-theia:1",
    );
  else if (!ide.State.Running) throw Error("IDE stopped during startup");
  const gate = await inspect("container", n.gate, id);
  if (!gate)
    await docker(
      "run",
      "-d",
      "--name",
      n.gate,
      "--label",
      owner,
      "--security-opt",
      "no-new-privileges=true",
      "--memory",
      "48m",
      "--pids-limit",
      "32",
      "-e",
      "NGINX_ENTRYPOINT_WORKER_PROCESSES_AUTOTUNE=1",
      "-e",
      "WORKSPACE_ID=" + id,
      "-e",
      "API_PORT=" + port,
      "--mount",
      "type=volume,src=" + n.volume + ",dst=/run/campuslab,readonly",
      "-p",
      "127.0.0.1::8080",
      gatewayImage,
    );
  const current = await inspect("container", n.gate, id);
  if (!current?.State.Running) throw Error("Gateway stopped during startup");
  const binding = current.NetworkSettings.Ports["8080/tcp"]?.[0];
  if (binding?.HostIp !== "127.0.0.1" || !Number(binding.HostPort))
    throw Error("Invalid private gateway binding");
  const check =
    "const h=require('node:http').get({socketPath:'/run/campuslab/ide.sock',path:'/',timeout:4000},r=>{r.resume();process.exitCode=r.statusCode===200?0:1});h.on('timeout',()=>h.destroy());h.on('error',()=>process.exit(1))";
  await docker("exec", n.ide, "node", "-e", check);
  return Number(binding.HostPort);
}
export async function pause(id: string, paused: boolean) {
  const n = names(id),
    info = await inspect("container", n.ide, id);
  if (!info?.State.Running) throw Error("Workspace unavailable");
  if (paused) {
    const gate = await inspect("container", n.gate, id);
    if (gate) await docker("exec", gate.Id, "nginx", "-s", "reload");
  }
  if (info.State.Paused !== paused)
    await docker(paused ? "pause" : "unpause", info.Id);
}
export async function snapshot(id: string) {
  const n = names(id);
  const info = await inspect("container", n.ide, id);
  if (!info?.State.Running) throw Error("Workspace unavailable");
  const data = await docker(
    "exec",
    info.Id,
    "node",
    "/opt/campuslab/snapshot.mjs",
  );
  const content = JSON.parse(data);
  if (
    content.format !== "campuslab-workspace-v1" ||
    !Array.isArray(content.files) ||
    !content.files.length ||
    content.files.length > 512
  )
    throw Error("Invalid snapshot");
  return { bytes: Buffer.from(data), count: content.files.length };
}
export async function cleanup(id: string) {
  const n = names(id);
  for (const name of [n.gate, n.ide]) {
    const info = await inspect("container", name, id);
    if (info) await docker("rm", "-f", info.Id);
  }
  if (await inspect("volume", n.volume, id))
    await docker("volume", "rm", n.volume);
}

export async function isRunning(id: string) {
  const n = names(id);
  const [ide, gate] = await Promise.all([
    inspect("container", n.ide, id),
    inspect("container", n.gate, id),
  ]);
  return Boolean(ide?.State.Running && gate?.State.Running);
}
