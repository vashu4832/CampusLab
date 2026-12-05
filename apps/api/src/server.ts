import { Agent, createServer } from "node:http";
import { realtime } from "./modules/realtime.js";
import { gatewayAccess } from "./modules/workspaces/access.js";
import { PrismaClient } from "./generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";
import { Redis } from "ioredis";
import { Client } from "minio";
import pino from "pino";
import { z } from "zod";
import { createApp } from "./app.js";
import { platform } from "./modules/platform.js";
const env = z
  .object({
    DATABASE_URL: z.url(),
    REDIS_URL: z.url(),
    MINIO_ENDPOINT: z.string().min(1),
    MINIO_PORT: z.coerce.number().int().positive(),
    MINIO_ROOT_USER: z.string().min(1),
    MINIO_ROOT_PASSWORD: z.string().min(8),
    API_PORT: z.coerce.number().int().positive().default(4000),
  })
  .parse(process.env);
const log = pino({ name: "api" });
const db = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: env.DATABASE_URL,
    connectionTimeoutMillis: 3000,
    statement_timeout: 3000,
  }),
});
const redis = new Redis(env.REDIS_URL, {
  commandTimeout: 3000,
  enableOfflineQueue: false,
});
redis.on("error", () => log.warn("Redis unavailable"));
const storage = new Client({
  endPoint: env.MINIO_ENDPOINT,
  port: env.MINIO_PORT,
  useSSL: process.env.MINIO_TLS === "true",
  accessKey: env.MINIO_ROOT_USER,
  secretKey: env.MINIO_ROOT_PASSWORD,
});
storage.setRequestOptions({ agent: new Agent({ timeout: 3000 }) });
async function check(name: string, probe: () => Promise<unknown>) {
  const start = Date.now();
  try {
    await probe();
  } catch (error) {
    log.warn(
      { dependency: name, elapsedMs: Date.now() - start },
      "Readiness check failed",
    );
    throw error;
  }
}
const app = createApp(async () => {
  await Promise.all([
    check("postgres", () => db.institution.count()),
    check("redis", () => redis.ping()),
    check("minio", () => storage.listBuckets()),
  ]);
});
const server = createServer(app);
app.use("/internal/workspaces", gatewayAccess(db, process.env));
const live = realtime(server, db, process.env);
app.use(
  "/api",
  platform(
    db,
    process.env,
    async (key) => {
      const count = await redis.eval(
        "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],300) end; return n",
        1,
        "campuslab:login:" + key,
      );
      return Number(count) <= 30;
    },
    live.signal,
  ),
);
server.listen(env.API_PORT, "127.0.0.1", () =>
  log.info({ port: env.API_PORT }, "Listening"),
);
function shutdown() {
  live.close();
  server.close(async () => {
    redis.disconnect();
    await db.$disconnect();
  });
}
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
