import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import process from "node:process";
import { Client } from "minio";
import { randomBytes } from "node:crypto";
import { performance } from "node:perf_hooks";

const env = process.env;
assert.equal(env.MINIO_ENDPOINT, "127.0.0.1");
assert.equal(env.MINIO_PORT, "19000");
const storage = new Client({
  endPoint: env.MINIO_ENDPOINT,
  port: Number(env.MINIO_PORT),
  useSSL: false,
  accessKey: env.MINIO_ROOT_USER,
  secretKey: env.MINIO_ROOT_PASSWORD,
});
const bucket = "phase0-" + randomUUID();
const key = "probe.txt";
const payload = randomUUID();
await storage.makeBucket(bucket);
try {
  await storage.putObject(bucket, key, payload);
  try {
    const stream = await storage.getObject(bucket, key);
    let contents = "";
    for await (const chunk of stream) contents += chunk.toString();
    assert.equal(contents, payload);
  } finally {
    await storage.removeObject(bucket, key);
  }
  if (process.argv.includes("--throughput")) {
    const data = randomBytes(1024 * 1024);
    const keys = ["sample-1", "sample-2"];
    try {
      const start = performance.now();
      const puts = await Promise.allSettled(
        keys.map((k) => storage.putObject(bucket, k, data)),
      );
      for (const r of puts) if (r.status === "rejected") throw r.reason;
      const uploaded = performance.now();
      const reads = await Promise.allSettled(
        keys.map(async (k) => {
          const stream = await storage.getObject(bucket, k);
          let size = 0;
          for await (const chunk of stream) {
            assert.ok(data.subarray(size, size + chunk.length).equals(chunk));
            size += chunk.length;
          }
          assert.equal(size, data.length);
        }),
      );
      for (const r of reads) if (r.status === "rejected") throw r.reason;
      process.stdout.write(
        JSON.stringify({
          concurrency: 2,
          MiB: 2,
          writeMiBps: 2000 / (uploaded - start),
          readMiBps: 2000 / (performance.now() - uploaded),
        }) + "\n",
      );
    } finally {
      await storage.removeObjects(bucket, keys);
    }
  }
} finally {
  await storage.removeBucket(bucket);
}
process.stdout.write("MinIO object round-trip and cleanup passed\n");
