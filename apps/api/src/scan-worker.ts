import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client.js";
import { Queue, Worker } from "bullmq";
import { objectStore } from "./modules/practicals/storage.js";
import { inspectArtifact, clamScan } from "./modules/practicals/scan.js";
import pino from "pino";
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
const storage = objectStore(process.env),
  log = pino({ name: "artifact-scanner" });
const url = new URL(process.env.REDIS_URL!);
const connection = {
  host: url.hostname,
  port: Number(url.port || 6379),
  password: decodeURIComponent(url.password) || undefined,
};
const queueName = process.env.SCAN_QUEUE ?? "campuslab-artifact-scans";
const queue = new Queue(queueName, { connection });
const worker = new Worker(
  queueName,
  async (job) =>
    inspectArtifact(db, storage, job.data.id, (bytes) =>
      clamScan(
        bytes,
        process.env.CLAM_HOST ?? "127.0.0.1",
        Number(process.env.CLAM_PORT ?? 13310),
      ),
    ),
  { connection, concurrency: 2 },
);
worker.on("error", () => log.error("Scan queue unavailable"));
worker.on("failed", (job) => log.warn({ artifact: job?.id }, "Scan deferred"));
let stopping = false;
async function reconcile() {
  const now = new Date();
  await db.artifact.updateMany({
    where: { state: "PENDING_UPLOAD", expiresAt: { lte: now } },
    data: { state: "REJECTED", detail: "Upload intent expired" },
  });
  const rows = await db.artifact.findMany({
    where: { state: "SCANNING" },
    select: { id: true },
  });
  for (const row of rows)
    await queue.add("inspect", row, {
      jobId: row.id,
      attempts: 3,
      backoff: { type: "exponential", delay: 3000 },
      removeOnComplete: true,
      removeOnFail: true,
    });
  const stale = await db.artifact.findMany({
    where: {
      stagingCleaned: false,
      expiresAt: { lt: new Date(Date.now() - 60000) },
      state: { notIn: ["PENDING_UPLOAD", "SCANNING"] },
    },
    take: 50,
  });
  for (const row of stale) {
    await storage.client.removeObject(storage.bucket, "incoming/" + row.id);
    await db.artifact.update({
      where: { id: row.id },
      data: { stagingCleaned: true },
    });
  }
  const unused = await db.artifact.findMany({
    where: { state: "REMOVED", checksum: { not: null }, evidence: null },
    take: 50,
  });
  for (const row of unused) {
    await storage.client.removeObject(
      storage.bucket,
      "evidence/" + row.id + "/" + row.checksum,
    );
    await db.artifact.updateMany({
      where: { id: row.id, state: "REMOVED" },
      data: { checksum: null },
    });
  }
}
async function loop() {
  while (!stopping) {
    try {
      await reconcile();
    } catch {
      log.warn("Artifact reconciliation will retry");
    }
    if (!stopping) await new Promise((resolve) => setTimeout(resolve, 3000));
  }
}
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => {
    stopping = true;
  });
await loop();
await worker.close();
await queue.close();
await db.$disconnect();
