import { insights } from "./insights.js";
import { reviewQueue } from "./review-queue.js";
import { evaluationRuns } from "./evaluation-runs.js";
import { gradingRoutes } from "./grading.js";
import express, { type ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { authModule } from "./auth.js";
import { academics } from "./academics.js";
import { workspaceRoutes } from "./workspaces/routes.js";
import { sessions, type SessionSignal } from "./sessions.js";
import { practicalRoutes } from "./practicals/routes.js";
import { objectStore, type ObjectStore } from "./practicals/storage.js";
import { HttpError, type DB } from "./contracts.js";
import pino from "pino";
const log = pino({ name: "api" });
export function platform(
  db: DB,
  env: NodeJS.ProcessEnv,
  limit: (key: string) => Promise<boolean>,
  signal: SessionSignal = () => {},
) {
  const api = express.Router();
  api.use(express.json({ limit: "64kb" }));
  api.use(authModule(db, env, limit));
  api.use("/institutions/:institutionId", academics(db));
  api.use("/institutions/:institutionId", gradingRoutes(db));
  api.use("/institutions/:institutionId", reviewQueue(db));
  api.use("/institutions/:institutionId", insights(db));
  api.use("/institutions/:institutionId", evaluationRuns(db));
  api.use("/institutions/:institutionId", workspaceRoutes(db));
  api.use("/institutions/:institutionId", sessions(db, signal));
  let storage: ObjectStore | undefined;
  api.use(
    "/institutions/:institutionId",
    practicalRoutes(db, () => (storage ??= objectStore(env))),
  );
  const errors: ErrorRequestHandler = (err, req, res, _next) => {
    void _next;
    const code = err.code;
    const status =
      err instanceof HttpError
        ? err.status
        : err instanceof ZodError
          ? 422
          : code === "P2025"
            ? 404
            : ["P2002", "P2003", "P2034"].includes(code)
              ? 409
              : err.type === "entity.too.large"
                ? 413
                : err.type === "entity.parse.failed"
                  ? 400
                  : 500;
    const message =
      err instanceof HttpError
        ? err.message
        : ({
            422: "Invalid input",
            404: "Record not found",
            409: "Conflicting change or duplicate record",
            413: "Request too large",
            400: "Invalid JSON",
          }[status as number] ?? "Service error");
    if (status === 500) {
      log.error(
        {
          requestId: res.get("X-Request-Id"),
          method: req.method,
          route: req.route?.path,
          errorType: err.constructor?.name,
          databaseCode: /^[A-Z0-9]{5}$/.test(code) ? code : undefined,
          adapterKind: /^[A-Za-z]{1,60}$/.test(err.cause?.kind ?? "")
            ? err.cause.kind
            : undefined,
        },
        "Request failed",
      );
    }
    res.status(status).json({ error: message });
  };
  api.use(errors);
  return api;
}
