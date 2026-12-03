import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import process from "node:process";
import { Client } from "minio";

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
} finally {
  await storage.removeBucket(bucket);
}
process.stdout.write("MinIO object round-trip and cleanup passed\n");
