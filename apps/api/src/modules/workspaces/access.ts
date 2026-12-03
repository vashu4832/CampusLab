import { Router, urlencoded } from "express";
import { createHash, randomBytes } from "node:crypto";
import { id, type DB } from "../contracts.js";
export const fingerprint = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export const secret = () => randomBytes(32).toString("base64url");
export const workspaceOrigin = (key: string, port: number) =>
  "http://w-" + key + ".localhost:" + port;
export function gatewayAccess(db: DB, env: NodeJS.ProcessEnv) {
  const r = Router(),
    portal = new URL(env.FRONTEND_ORIGIN ?? "http://127.0.0.1:15173").origin;
  r.use((_q, s, next) => {
    s.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
    next();
  });
  r.all(
    "/:key/:action",
    urlencoded({ extended: false, limit: "2kb" }),
    async (q, s) => {
      const key = id.safeParse(q.params.key);
      if (!key.success) {
        s.sendStatus(403);
        return;
      }
      const now = new Date();
      const w = await db.workspace.findFirst({
        where: {
          id: key.data,
          state: "RUNNING",
          command: null,
          expiresAt: { gt: now },
          member: { active: true, roleName: "STUDENT" },
          session: { state: "LIVE", endsAt: { gt: now } },
        },
        include: {
          member: { select: { accountId: true } },
          session: {
            include: {
              assignment: {
                include: {
                  version: {
                    include: { practical: { select: { subjectId: true } } },
                  },
                },
              },
            },
          },
        },
      });
      if (!w?.port) {
        s.sendStatus(403);
        return;
      }
      const [login, scope] = await Promise.all([
        db.refreshSession.findFirst({
          where: {
            id: w.loginSessionId,
            accountId: w.member.accountId,
            expiresAt: { gt: now },
            revokedAt: null,
          },
          select: { id: true },
        }),
        db.academicAccess.findFirst({
          where: {
            memberId: w.memberId,
            institutionId: w.institutionId,
            subjectId: w.session.assignment.version.practical.subjectId,
          },
          select: { memberId: true },
        }),
      ]);
      if (!login || !scope) {
        s.sendStatus(403);
        return;
      }
      if (q.params.action === "exchange" && q.method === "POST") {
        const ticket = q.body?.ticket;
        if (
          q.get("Origin") !== portal ||
          typeof ticket !== "string" ||
          ticket.length !== 43
        ) {
          s.sendStatus(403);
          return;
        }
        const access = secret();
        const changed = await db.workspace.updateMany({
          where: {
            id: w.id,
            state: "RUNNING",
            command: null,
            ticketDigest: fingerprint(ticket),
            ticketUntil: { gt: now },
          },
          data: {
            ticketDigest: null,
            ticketUntil: null,
            accessDigest: fingerprint(access),
          },
        });
        if (!changed.count) {
          s.sendStatus(403);
          return;
        }
        s.cookie("cl_workspace", access, {
          httpOnly: true,
          sameSite: "lax",
          path: "/",
          maxAge: w.expiresAt.getTime() - Date.now(),
        });
        s.redirect(303, "/#/home/project");
        return;
      }
      if (q.params.action === "authorize") {
        const expected = workspaceOrigin(w.id, w.port),
          from = q.get("X-Workspace-Origin");
        const cookie = q.headers.cookie
          ?.split(";")
          .map((c) => c.trim())
          .find((c) => c.startsWith("cl_workspace="))
          ?.slice(13);
        if (
          q.get("X-Workspace-Host") !== new URL(expected).host ||
          (from && from !== expected) ||
          (q.get("X-Workspace-Upgrade") && !from) ||
          !cookie ||
          fingerprint(cookie) !== w.accessDigest
        ) {
          s.sendStatus(403);
          return;
        }
        s.sendStatus(204);
        return;
      }
      s.sendStatus(403);
    },
  );
  return r;
}
