import { spawnSync } from "node:child_process";
import process from "node:process";
import { URL } from "node:url";
const url = new URL(process.env.DATABASE_URL);
if (url.host !== "127.0.0.1:15432")
  throw Error("Phase 1 tests require the Desktop database port");
url.pathname = "/campuslab_phase1_test";
url.searchParams.set("connect_timeout", "45");
const sessionsOnly = process.argv.includes("--sessions");
const classroom = process.argv.includes("--classroom");
const workspace = classroom || process.argv.includes("--workspaces");
const phase2 =
  workspace || process.argv.includes("--practicals") || sessionsOnly;
const env = {
  ...process.env,
  WORKSPACE_TEST: workspace ? "1" : "0",
  ...(process.argv.includes("--classroom-http")
    ? { CLASSROOM_PROBE: "1" }
    : {}),
  ...(classroom ? { WORKSPACE_CAPACITY: "2", CLASSROOM_IDE_TEST: "1" } : {}),
  DATABASE_URL: url.href,
  SESSIONS_ONLY: sessionsOnly ? "1" : "0",
  [phase2 ? "PHASE2_TEST" : "PHASE1_TEST"]: "1",
};
for (const args of [
  ["exec", "prisma", "migrate", "deploy"],
  [
    "exec",
    "vitest",
    "run",
    phase2
      ? "apps/api/test/practicals.test.ts"
      : "apps/api/test/phase1.test.ts",
    "--testTimeout",
    "60000",
    ...(classroom || process.argv.includes("--classroom-http")
      ? ["--silent=false"]
      : []),
    ...(process.argv.includes("--classroom-http")
      ? ["-t", "measures a two-student"]
      : []),
    ...(classroom
      ? ["-t", "measures concurrent workspace"]
      : workspace
        ? ["-t", "opens real Theia|verifies hybrid submission"]
        : []),
    ...(sessionsOnly
      ? ["-t", "publishes immutable|enforces session transitions"]
      : []),
  ],
]) {
  const result = spawnSync(
    process.execPath,
    [process.env.npm_execpath, ...args],
    { env, stdio: "inherit" },
  );
  if (result.status !== 0) process.exit(result.status ?? 1);
}
