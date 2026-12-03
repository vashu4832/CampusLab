import { PrismaClient } from "@campuslab/api/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Queue, Worker } from "bullmq";
import { lifecycle } from "./lifecycle.js";
export function startManager(env: NodeJS.ProcessEnv) {
  const db = new PrismaClient({
      adapter: new PrismaPg({ connectionString: env.DATABASE_URL }),
    }),
    url = new URL(env.REDIS_URL!);
  const connection = {
    host: url.hostname,
    port: Number(url.port || 6379),
    password: decodeURIComponent(url.password) || undefined,
  };
  const name = env.WORKSPACE_QUEUE ?? "campuslab-desktop-workspaces",
    queue = new Queue(name, { connection }),
    processJob = lifecycle(db, env);
  const worker = new Worker(name, (job) => processJob(job.data.id), {
    connection,
    concurrency: 1,
  });
  worker.on("error", () => console.error("Workspace queue connection failed"));
  let stopping = false;
  const interval = Number(env.WORKSPACE_POLL_MS ?? 3000);
  async function loop() {
    while (!stopping) {
      try {
        const rows = await db.workspace.findMany({
          where: { cleanedAt: null },
          select: { id: true },
        });
        for (const row of rows)
          await queue.add("reconcile", row, {
            jobId: row.id,
            removeOnComplete: true,
            removeOnFail: true,
          });
      } catch {
        console.error("Workspace reconciliation will retry");
      }
      await new Promise((resolve) => setTimeout(resolve, interval));
    }
    await worker.close();
    await queue.close();
    await db.$disconnect();
  }
  for (const sig of ["SIGTERM", "SIGINT"])
    process.once(sig, () => {
      stopping = true;
    });
  return loop();
}
