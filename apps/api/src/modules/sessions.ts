import { Router } from "express";
import { z } from "zod";
import { AttendanceStatus, SessionState } from "../generated/prisma/client.js";
import { audit, id, HttpError, type DB } from "./contracts.js";
import { scoped, type Context } from "./scoped.js";
import { assignment, subjectAccess } from "./practicals/routes.js";
export type SessionSignal = (tenant: string, subject: string) => void;
const transitions: Record<SessionState, SessionState[]> = {
  SCHEDULED: ["READY"],
  READY: ["LIVE"],
  LIVE: ["PAUSED", "COMPLETED"],
  PAUSED: ["LIVE", "COMPLETED"],
  COMPLETED: [],
};
function eligible(c: Context) {
  if (
    !c.permissions.has("session.manage") &&
    !c.permissions.has("session.join")
  )
    throw new HttpError(403, "Permission denied");
  return {
    institutionId: c.tenant,
    assignment: {
      version: {
        practical: {
          subject: {
            assignments: {
              some: { institutionId: c.tenant, memberId: c.member },
            },
          },
        },
      },
    },
  };
}
async function lookup(c: Context, key: string) {
  const session = await c.tx.labSession.findFirstOrThrow({
    where: { institutionId: c.tenant, id: key },
    include: {
      assignment: {
        include: {
          version: { include: { practical: { select: { subjectId: true } } } },
        },
      },
    },
  });
  const subject = session.assignment.version.practical.subjectId;
  await subjectAccess(c, subject);
  return { session, subject };
}
async function notify(
  c: Context,
  sessionId: string,
  subjectId: string,
  message: string,
) {
  const members = await c.tx.academicAccess.findMany({
    where: { institutionId: c.tenant, subjectId, member: { active: true } },
    select: { memberId: true },
  });
  await c.tx.sessionNotice.createMany({
    data: members.map((m) => ({
      ...m,
      institutionId: c.tenant,
      sessionId,
      message,
    })),
  });
}
async function mark(
  c: Context,
  sessionId: string,
  memberId: string,
  status: AttendanceStatus,
  source: string,
  reason: string,
) {
  const previous = await c.tx.attendance.findUnique({
    where: { sessionId_memberId: { sessionId, memberId } },
  });
  if (source === "JOIN" && previous) return previous;
  const values = { status, source, markedBy: c.actor, markedAt: new Date() };
  const record = await c.tx.attendance.upsert({
    where: { sessionId_memberId: { sessionId, memberId } },
    create: { ...values, institutionId: c.tenant, sessionId, memberId },
    update: values,
  });
  await c.tx.attendanceChange.create({
    data: {
      institutionId: c.tenant,
      attendanceId: record.id,
      actorId: c.actor,
      status,
      previous: previous?.status,
      reason,
    },
  });
  await audit(
    c.tx,
    c.tenant,
    c.actor,
    "attendance." + source.toLowerCase(),
    record.id,
  );
  return record;
}
export function sessions(db: DB, signal: SessionSignal) {
  const r = Router({ mergeParams: true }),
    run = scoped(db);
  r.get(
    "/sessions",
    run(undefined, (c) =>
      c.tx.labSession.findMany({
        where: eligible(c),
        include: {
          assignment: {
            select: { version: { select: { title: true, revision: true } } },
          },
          attendance: {
            where: { memberId: c.member },
            select: { status: true },
          },
        },
        orderBy: { startsAt: "desc" },
      }),
    ),
  );
  r.get(
    "/session-notices",
    run(undefined, (c) =>
      c.tx.sessionNotice.findMany({
        where: {
          institutionId: c.tenant,
          memberId: c.member,
          session: eligible(c),
        },
        select: { id: true, message: true, sessionId: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
    ),
  );
  r.post(
    "/sessions",
    run("session.manage", async (c, q) => {
      const b = z
        .object({
          assignmentId: id,
          startsAt: z.iso.datetime(),
          endsAt: z.iso.datetime(),
        })
        .parse(q.body);
      const start = new Date(b.startsAt),
        end = new Date(b.endsAt);
      if (start >= end || end.getTime() <= Date.now())
        throw new HttpError(
          422,
          "Choose an end after the start and in the future",
        );
      const a = await assignment(c, b.assignmentId);
      const session = await c.tx.labSession.create({
        data: {
          institutionId: c.tenant,
          assignmentId: a.id,
          startsAt: start,
          endsAt: end,
        },
      });
      await notify(
        c,
        session.id,
        a.version.practical.subjectId,
        a.version.title + " scheduled for " + start.toISOString(),
      );
      await audit(c.tx, c.tenant, c.actor, "session.schedule", session.id);
      c.afterCommit(() => signal(c.tenant, a.version.practical.subjectId));
      return session;
    }),
  );
  r.post(
    "/sessions/:key/state",
    run("session.manage", async (c, q) => {
      const { session, subject } = await lookup(c, id.parse(q.params.key)),
        b = z
          .object({
            state: z.enum(SessionState),
            revision: z.number().int().positive(),
          })
          .parse(q.body);
      if (
        !transitions[session.state].includes(b.state) ||
        session.revision !== b.revision
      )
        throw new HttpError(409, "Invalid or stale session transition");
      if (
        b.state === "LIVE" &&
        (Date.now() < session.startsAt.getTime() ||
          Date.now() >= session.endsAt.getTime())
      )
        throw new HttpError(409, "Outside the scheduled session window");
      const updated = await c.tx.labSession.updateMany({
        where: {
          institutionId: c.tenant,
          id: session.id,
          revision: b.revision,
        },
        data: { state: b.state, revision: { increment: 1 } },
      });
      if (!updated.count) throw new HttpError(409, "Session changed");
      await notify(
        c,
        session.id,
        subject,
        session.assignment.version.title + " is " + b.state.toLowerCase(),
      );
      await audit(
        c.tx,
        c.tenant,
        c.actor,
        "session." + b.state.toLowerCase(),
        session.id,
      );
      c.afterCommit(() => signal(c.tenant, subject));
      return { state: b.state };
    }),
  );
  r.post(
    "/sessions/:key/join",
    run("session.join", async (c, q) => {
      const { session, subject } = await lookup(c, id.parse(q.params.key));
      if (session.state !== "LIVE" || session.endsAt.getTime() <= Date.now())
        throw new HttpError(409, "Session is not open for joining");
      const row = await mark(
        c,
        session.id,
        c.member,
        "PRESENT",
        "JOIN",
        "Student joined live session",
      );
      c.afterCommit(() => signal(c.tenant, subject));
      return row;
    }),
  );
  r.get(
    "/sessions/:key/roster",
    run("attendance.mark", async (c, q) => {
      const { session, subject } = await lookup(c, id.parse(q.params.key));
      return c.tx.membership.findMany({
        where: {
          institutionId: c.tenant,
          active: true,
          role: { permissions: { some: { permission: "session.join" } } },
          assignments: { some: { subjectId: subject } },
        },
        select: {
          id: true,
          account: { select: { name: true } },
          attendance: {
            where: { sessionId: session.id },
            include: { history: { orderBy: { markedAt: "asc" } } },
          },
        },
        orderBy: { account: { name: "asc" } },
      });
    }),
  );
  r.post(
    "/sessions/:key/attendance",
    run("attendance.mark", async (c, q) => {
      const { session, subject } = await lookup(c, id.parse(q.params.key)),
        b = z
          .object({
            memberId: id,
            status: z.enum(AttendanceStatus),
            reason: z.string().trim().min(1).max(400),
          })
          .parse(q.body);
      if (["SCHEDULED", "READY"].includes(session.state))
        throw new HttpError(409, "Session has not started");
      await c.tx.membership.findFirstOrThrow({
        where: {
          id: b.memberId,
          institutionId: c.tenant,
          active: true,
          role: { permissions: { some: { permission: "session.join" } } },
          assignments: { some: { subjectId: subject } },
        },
      });
      const row = await mark(
        c,
        session.id,
        b.memberId,
        b.status,
        "FACULTY",
        b.reason,
      );
      c.afterCommit(() => signal(c.tenant, subject));
      return row;
    }),
  );
  return r;
}
