import { Worker, UnrecoverableError } from "bullmq";
import pino from "pino";

export function startWorker(service: string) {
  const log = pino({ name: service });
  const endpoint = new URL(process.env.REDIS_URL ?? "");
  const worker = new Worker(
    "foundation-" + service,
    async (job) => {
      if (job.name !== "ping")
        throw new UnrecoverableError("Unsupported foundation job");
      return { service, status: "ready" };
    },
    {
      connection: {
        host: endpoint.hostname,
        port: Number(endpoint.port || 6379),
        username: decodeURIComponent(endpoint.username) || undefined,
        password: decodeURIComponent(endpoint.password) || undefined,
        db: Number(endpoint.pathname.slice(1) || 0),
        tls: endpoint.protocol === "rediss:" ? {} : undefined,
      },
    },
  );
  worker.on("ready", () => log.info("Queue connected"));
  worker.on("error", () => log.error("Queue connection error"));
  const close = () => {
    void worker.close().catch(() => {
      process.exitCode = 1;
    });
  };
  process.once("SIGINT", close);
  process.once("SIGTERM", close);
}
