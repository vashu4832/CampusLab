import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import process from "node:process";
import { URL } from "node:url";
const db = new URL(process.env.DATABASE_URL);
assert.equal(db.host, "127.0.0.1:15432");
assert.equal(db.pathname, "/campuslab");
assert.equal(new URL(process.env.REDIS_URL).host, "127.0.0.1:16379");
assert.equal(process.env.MINIO_ENDPOINT, "127.0.0.1");
assert.equal(process.env.MINIO_PORT, "19000");
for (const args of [
  ["exec", "turbo", "typecheck", "--force", "--concurrency=2"],
  ["lint"],
  ["exec", "turbo", "build", "--force", "--concurrency=1"],
  ["--filter", "@campuslab/api", "exec", "tsx", "test/check-databases.ts"],
  ["test"],
  ["exec", "node", "packages/worker-runtime/check-workers.mjs"],
  ["exec", "node", "apps/api/test/check-storage.mjs"],
  ["test:phase1"],
  ["test:phase2"],
]) {
  const result = spawnSync(
    process.execPath,
    [process.env.npm_execpath, ...args],
    { stdio: "inherit" },
  );
  if (result.status !== 0) process.exit(result.status ?? 1);
}
for (const port of [14000, 15173]) {
  const r = await globalThis.fetch("http://127.0.0.1:" + port + "/api/ready");
  assert.equal(r.status, 200);
  assert.equal((await r.json()).status, "ready");
}
process.stdout.write("Desktop Phases 0–3 passed\n");
