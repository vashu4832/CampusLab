import assert from "node:assert/strict";
import process from "node:process";
import { URL } from "node:url";
import { Queue, QueueEvents } from "bullmq";

const endpoint = new URL(process.env.REDIS_URL);
assert.equal(endpoint.protocol, "redis:");
assert.equal(endpoint.host, "127.0.0.1:16379");
const connection = { host: endpoint.hostname, port: Number(endpoint.port) };
for (const service of [
  "workspace-manager",
  "evaluation-worker",
  "notification-worker",
]) {
  const name = "foundation-" + service;
  const queue = new Queue(name, { connection });
  const events = new QueueEvents(name, { connection });
  try {
    await events.waitUntilReady();
    const job = await queue.add(
      "ping",
      {},
      { removeOnComplete: 10, removeOnFail: 10 },
    );
    assert.deepEqual(await job.waitUntilFinished(events, 15000), {
      service,
      status: "ready",
    });
    process.stdout.write(service + " processed its ping job\n");
  } finally {
    await Promise.all([queue.close(), events.close()]);
  }
}
