import { createConnection } from "node:net";
import { createHash } from "node:crypto";
import type { DB } from "../contracts.js";
import type { ObjectStore } from "./storage.js";
import { signatureMatches } from "./policy.js";
export function clamScan(
  bytes: Buffer,
  host: string,
  port: number,
): Promise<"CLEAN" | "QUARANTINED"> {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host, port });
    let response = "";
    const timer = setTimeout(
      () => socket.destroy(Error("Scan timed out")),
      60000,
    );
    socket.on("error", reject);
    socket.on("close", () => {
      clearTimeout(timer);
      reject(Error("Incomplete scanner response"));
    });
    socket.on("connect", () => {
      const length = Buffer.alloc(4);
      length.writeUInt32BE(bytes.length);
      socket.write("zINSTREAM\0");
      socket.write(length);
      socket.write(bytes);
      socket.write(Buffer.alloc(4));
    });
    socket.on("data", (part) => {
      response += part.toString();
      if (response.length > 4096) {
        socket.destroy(Error("Invalid scanner response"));
        return;
      }
      if (response.includes("\0")) {
        const line = response.split("\0")[0];
        if (line === "stream: OK") resolve("CLEAN");
        else if (line.startsWith("stream: ") && line.endsWith(" FOUND"))
          resolve("QUARANTINED");
        else reject(Error("Scanner unavailable"));
        socket.destroy();
      }
    });
  });
}
export async function inspectArtifact(
  db: DB,
  storage: ObjectStore,
  id: string,
  scan: (b: Buffer) => Promise<"CLEAN" | "QUARANTINED">,
) {
  const f = await db.artifact.findFirst({ where: { id, state: "SCANNING" } });
  if (!f) return;
  const stream = await storage.client.getObject(
    storage.bucket,
    "incoming/" + id,
  );
  let total = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    total += chunk.length;
    if (total > f.bytes) break;
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  if (total !== f.bytes || !signatureMatches(f.mime, bytes)) {
    await db.artifact.updateMany({
      where: { id, state: "SCANNING" },
      data: {
        state: "REJECTED",
        detail: "File contents do not match the declared format or size",
      },
    });
    return;
  }
  const state = await scan(bytes);
  if (state === "QUARANTINED") {
    await db.artifact.updateMany({
      where: { id, state: "SCANNING" },
      data: { state, detail: "Malware detected" },
    });
    return;
  }
  const checksum = createHash("sha256").update(bytes).digest("hex"),
    key = "evidence/" + id + "/" + checksum;
  await storage.client.putObject(storage.bucket, key, bytes, bytes.length, {
    "Content-Type": "application/octet-stream",
  });
  const changed = await db.artifact.updateMany({
    where: { id, state: "SCANNING" },
    data: { state: "CLEAN", checksum, detail: null },
  });
  if (!changed.count) {
    const current = await db.artifact.findUnique({ where: { id } });
    if (current?.checksum !== checksum)
      await storage.client.removeObject(storage.bucket, key);
  }
}
