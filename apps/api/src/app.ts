import express from "express";
import { randomUUID } from "node:crypto";
export function createApp(checkDependencies: () => Promise<void>) {
  const app = express();
  app.disable("x-powered-by");
  app.use((_req, res, next) => {
    res.set({
      "X-Request-Id": randomUUID(),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    });
    next();
  });
  app.get("/api/health", (_req, res) => res.json({ status: "alive" }));
  app.get("/api/ready", async (_req, res) => {
    try {
      await checkDependencies();
      res.json({ status: "ready" });
    } catch {
      res.status(503).json({ status: "unavailable" });
    }
  });
  return app;
}
