import { Router } from "express";
import { z } from "zod";
import { id, audit, HttpError, type DB } from "../contracts.js";
import { scoped } from "../scoped.js";
import { subjectAccess } from "../practicals/routes.js";
import { policy } from "../practicals/policy.js";
import { fingerprint, secret, workspaceOrigin } from "./access.js";
const fields = {
  id: true,
  runtime: true,
  templateVersion: true,
  state: true,
  command: true,
  error: true,
  expiresAt: true,
  memberId: true,
  createdAt: true,
} as const;
export function workspaceRoutes(db: DB) {
  const capacity = z.coerce
    .number()
    .int()
    .positive()
    .parse(process.env.WORKSPACE_CAPACITY ?? 1);
  const r = Router({ mergeParams: true }),
    run = scoped(db);
  r.get(
    "/sessions/:session/workspaces",
    run(undefined, async (c, q) => {
      const session = await c.tx.labSession.findFirstOrThrow({
        where: { id: id.parse(q.params.session), institutionId: c.tenant },
        include: {
          assignment: {
            include: { version: { include: { practical: true } } },
          },
        },
      });
      await subjectAccess(c, session.assignment.version.practical.subjectId);
      const monitor = c.permissions.has("workspace.monitor");
      if (!monitor && !c.permissions.has("workspace.use"))
        throw new HttpError(403, "Permission denied");
      return c.tx.workspace.findMany({
        where: {
          institutionId: c.tenant,
          sessionId: session.id,
          ...(monitor ? {} : { memberId: c.member }),
        },
        select: {
          ...fields,
          member: { select: { account: { select: { name: true } } } },
        },
        orderBy: { createdAt: "desc" },
      });
    }),
  );
  r.post(
    "/sessions/:session/workspaces",
    run(
      "workspace.use",
      async (c, q) => {
        // Admission reads a global count. Serialize its short database-only
        // section with manager transitions; provisioning happens after commit.
        await c.tx.$executeRaw`LOCK TABLE "Workspace" IN SHARE ROW EXCLUSIVE MODE`;
        const session = await c.tx.labSession.findFirstOrThrow({
          where: { id: id.parse(q.params.session), institutionId: c.tenant },
          include: {
            assignment: {
              include: { version: { include: { practical: true } } },
            },
          },
        });
        await subjectAccess(c, session.assignment.version.practical.subjectId);
        const p = policy.parse(session.assignment.version.policy);
        if (p.configuration.mode === "FILE_UPLOAD")
          throw new HttpError(422, "File-only practical");
        const expiresAt = new Date(
          Math.min(
            session.endsAt.getTime(),
            session.assignment.dueAt.getTime(),
            Date.now() + 7200000,
          ),
        );
        if (session.state !== "LIVE" || expiresAt <= new Date())
          throw new HttpError(
            409,
            "A live session within the deadline is required",
          );
        const prior = await c.tx.workspace.findFirst({
          where: {
            sessionId: session.id,
            memberId: c.member,
            state: { in: ["QUEUED", "PROVISIONING", "RUNNING", "SUSPENDED"] },
          },
        });
        if (prior) return { id: prior.id, state: prior.state };
        if (
          (await c.tx.attempt.count({
            where: { assignmentId: session.assignmentId, memberId: c.member },
          })) >= p.maxAttempts
        )
          throw new HttpError(409, "Attempt limit reached");
        if (
          (await c.tx.workspace.count({ where: { cleanedAt: null } })) >=
          capacity
        )
          throw new HttpError(409, "Workspace capacity reached");
        const w = await c.tx.workspace.create({
          data: {
            institutionId: c.tenant,
            sessionId: session.id,
            memberId: c.member,
            loginSessionId: c.loginSessionId,
            runtime: p.configuration.runtime,
            templateVersion: "1",
            expiresAt,
            command: "START",
            artifactIds: [],
          },
          select: fields,
        });
        await audit(c.tx, c.tenant, c.actor, "workspace.request", w.id);
        return w;
      },
      true,
    ),
  );
  r.post(
    "/workspaces/:key/:action",
    run("workspace.use", async (c, q) => {
      const w = await c.tx.workspace.findFirstOrThrow({
        where: {
          institutionId: c.tenant,
          memberId: c.member,
          id: id.parse(q.params.key),
        },
        include: {
          session: {
            include: {
              assignment: {
                include: { version: { include: { practical: true } } },
              },
            },
          },
        },
      });
      await subjectAccess(c, w.session.assignment.version.practical.subjectId);
      const action = z
        .enum(["launch", "suspend", "resume", "terminate", "submit"])
        .parse(q.params.action);
      if (w.loginSessionId !== c.loginSessionId)
        throw new HttpError(403, "Use the login that created this workspace");
      if (
        action === "submit" &&
        w.requestId &&
        q.body?.requestId === w.requestId &&
        (w.command === "SUBMIT" || w.state === "SUBMITTED")
      )
        return { state: w.state, command: w.command };
      if (w.command || !["RUNNING", "SUSPENDED"].includes(w.state))
        throw new HttpError(409, "Workspace is not available for this action");
      if (
        action !== "terminate" &&
        (w.expiresAt <= new Date() || w.session.state !== "LIVE")
      )
        throw new HttpError(409, "Session is no longer live");
      if (action === "launch") {
        if (w.state !== "RUNNING" || !w.port)
          throw new HttpError(409, "Workspace is not running");
        const ticket = secret();
        await c.tx.workspace.update({
          where: { id: w.id },
          data: {
            ticketDigest: fingerprint(ticket),
            ticketUntil: new Date(Date.now() + 60000),
            loginSessionId: c.loginSessionId,
          },
        });
        return { url: workspaceOrigin(w.id, w.port) + "/__launch", ticket };
      }
      if (
        (action === "resume") !== (w.state === "SUSPENDED") &&
        action !== "terminate"
      )
        throw new HttpError(409, "Invalid workspace transition");
      const artifactIds =
        action === "submit"
          ? z
              .array(id)
              .max(8)
              .parse(q.body?.artifactIds ?? [])
          : [];
      if (action === "submit") {
        const mode = w.session.assignment.version.mode;
        if (mode === "HYBRID" && !artifactIds.length)
          throw new HttpError(422, "Hybrid work requires a clean upload");
        if (mode === "BROWSER_WORKSPACE" && artifactIds.length)
          throw new HttpError(422, "Unexpected file evidence");
        if (
          (await c.tx.artifact.count({
            where: {
              institutionId: c.tenant,
              assignmentId: w.session.assignmentId,
              memberId: c.member,
              state: "CLEAN",
              id: { in: artifactIds },
              evidence: null,
            },
          })) !== artifactIds.length
        )
          throw new HttpError(422, "Select your clean unsubmitted evidence");
      }
      const command = (
        {
          suspend: "SUSPEND",
          resume: "RESUME",
          terminate: "TERMINATE",
          submit: "SUBMIT",
        } as const
      )[action];
      await c.tx.workspace.update({
        where: { id: w.id },
        data: {
          command,
          accessDigest: null,
          ticketDigest: null,
          artifactIds,
          requestId: action === "submit" ? id.parse(q.body.requestId) : null,
        },
      });
      await audit(c.tx, c.tenant, c.actor, "workspace." + action, w.id);
      return { command };
    }),
  );
  return r;
}
