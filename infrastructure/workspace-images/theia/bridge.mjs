import { initialize } from "./templates.mjs";
import { spawn } from "node:child_process";
import net from "node:net";
import fs from "node:fs";
import process from "node:process";

// The workspace has only loopback. A private Unix socket connects it to its gateway.
initialize(process.env.WORKSPACE_RUNTIME ?? "PYTHON", "/home/project");
const path = "/run/campuslab/ide.sock";
fs.rmSync(path, { force: true });
const ide = spawn(
  process.execPath,
  [
    "/home/theia/applications/browser/lib/backend/main.js",
    "/home/project",
    "--hostname=127.0.0.1",
    "--port=3000",
  ],
  { stdio: "inherit" },
);
const bridge = net.createServer((client) => {
  const upstream = net.connect(3000, "127.0.0.1");
  client.on("error", () => upstream.destroy());
  upstream.on("error", () => client.destroy());
  client.on("close", () => upstream.destroy());
  upstream.on("close", () => client.destroy());
  client.pipe(upstream).pipe(client);
});
// Only the paired gateway mounts this workspace-specific socket volume.
bridge.listen(path, () => fs.chmodSync(path, 0o666));
process.once("SIGTERM", () => ide.kill("SIGTERM"));
ide.once("exit", (code) => {
  bridge.close();
  process.exit(code ?? 1);
});
