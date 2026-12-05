import { PrismaClient } from "@campuslab/api/client";
import { objectStore } from "@campuslab/api/storage";
import { PrismaPg } from "@prisma/adapter-pg";
import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { evaluate } from "./execution.js";
export async function processEvaluations(env: NodeJS.ProcessEnv) {
  const db = new PrismaClient({
      adapter: new PrismaPg({ connectionString: env.DATABASE_URL }),
    }),
    storage = objectStore(env);
  let stopping = false;
  for (const sig of ["SIGINT", "SIGTERM"])
    process.once(sig, () => {
      stopping = true;
    });
  while (!stopping) {
    try {
      await db.evaluationRun.updateMany({
        where: {
          state: "RUNNING",
          startedAt: { lt: new Date(Date.now() - 15 * 60000) },
        },
        data: {
          state: "FAILED",
          error: "Worker interrupted. Request a new run.",
          endedAt: new Date(),
        },
      });
      const job = await db.evaluationRun.findFirst({
        where: { state: "QUEUED" },
        orderBy: { createdAt: "asc" },
        include: {
          plan: true,
          attempt: {
            include: { workspaceSnapshot: { include: { workspace: true } } },
          },
        },
      });
      if (!job) {
        await delay(1500);
        continue;
      }
      const claim = await db.evaluationRun.updateMany({
        where: { id: job.id, state: "QUEUED" },
        data: { state: "RUNNING", startedAt: new Date() },
      });
      if (!claim.count) continue;
      try {
        const snapshot = job.attempt.workspaceSnapshot;
        if (!snapshot) throw Error("Missing snapshot");
        const stream = await storage.client.getObject(
          storage.bucket,
          "workspace/" + snapshot.workspaceId + "/" + snapshot.checksum,
        );
        const chunks: Buffer[] = [];
        let size = 0;
        for await (const c of stream) {
          size += c.length;
          if (size > 12 * 1024 * 1024) throw Error("Snapshot limit exceeded");
          chunks.push(c);
        }
        const bytes = Buffer.concat(chunks);
        if (
          createHash("sha256").update(bytes).digest("hex") !== snapshot.checksum
        )
          throw Error("Snapshot integrity check failed");
        const tests = job.plan.cases as Array<{
          name: string;
          input: string;
          expected: string;
          marks: number;
        }>;
        const results = [];
        for (const test of tests)
          results.push(
            await evaluate(
              snapshot.workspace.runtime,
              bytes.toString("utf8"),
              test,
            ),
          );
        await db.evaluationRun.update({
          where: { id: job.id },
          data: { state: "COMPLETE", results, endedAt: new Date() },
        });
      } catch {
        await db.evaluationRun.update({
          where: { id: job.id },
          data: {
            state: "FAILED",
            error:
              "Execution unavailable. Verify the snapshot and runtime before retrying.",
            endedAt: new Date(),
          },
        });
      }
    } catch {
      console.error("Evaluation queue unavailable; retrying");
      await delay(3000);
    }
  }
  await db.$disconnect();
}
