import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import process from "node:process";
import console from "node:console";
import { pathToFileURL } from "node:url";
import { Client } from "minio";

const digest = (value) => createHash("sha256").update(value).digest("hex");
async function checksum(stream) {
  const hash = createHash("sha256");
  for await (const bytes of stream) hash.update(bytes);
  return hash.digest("hex");
}

export async function objects(action, store, bucket, dir) {
  const manifest = join(dir, "objects.json");
  if (action === "backup") {
    await mkdir(dir); // A partial backup must never replace an earlier one.
    const entries = [];
    for await (const item of store.listObjectsV2(bucket, "", true)) {
      const file = join(dir, digest(item.name));
      const stat = await store.statObject(bucket, item.name);
      await pipeline(
        await store.getObject(bucket, item.name),
        createWriteStream(file, { flags: "wx" }),
      );
      entries.push({
        key: item.name,
        size: stat.size,
        metadata: stat.metaData,
        sha256: await checksum(createReadStream(file)),
      });
    }
    await writeFile(manifest, JSON.stringify(entries), { flag: "wx" });
    return entries.length;
  }
  assert.ok(["restore", "verify"].includes(action));
  const entries = JSON.parse(await readFile(manifest, "utf8"));
  for (const entry of entries) {
    const file = join(dir, digest(entry.key));
    if (action === "restore") {
      assert.equal(
        await checksum(createReadStream(file)),
        entry.sha256,
        "Backup bytes differ",
      );
      let present = true;
      try {
        await store.statObject(bucket, entry.key);
      } catch (error) {
        if (!["NotFound", "NoSuchKey"].includes(error.code)) throw error;
        present = false;
      }
      if (!present)
        await store.fPutObject(bucket, entry.key, file, entry.metadata);
    }
    const stat = await store.statObject(bucket, entry.key);
    assert.equal(stat.size, entry.size);
    assert.deepEqual(stat.metaData, entry.metadata);
    assert.equal(
      await checksum(await store.getObject(bucket, entry.key)),
      entry.sha256,
      "Restored bytes differ",
    );
  }
  return entries.length;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [action, dir] = process.argv.slice(2);
  assert.ok(action && dir && process.env.ARTIFACT_BUCKET);
  const client = new Client({
    endPoint: process.env.MINIO_ENDPOINT,
    port: Number(process.env.MINIO_PORT),
    useSSL: process.env.MINIO_TLS === "true",
    accessKey: process.env.MINIO_ROOT_USER,
    secretKey: process.env.MINIO_ROOT_PASSWORD,
  });
  console.log(
    JSON.stringify({
      action,
      objects: await objects(action, client, process.env.ARTIFACT_BUCKET, dir),
    }),
  );
}
