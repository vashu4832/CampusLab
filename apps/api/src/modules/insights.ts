import { Router } from "express";
import { z } from "zod";
import { Prisma } from "../generated/prisma/client.js";
import { scoped, type Context } from "./scoped.js";
import { id, audit, type DB, HttpError } from "./contracts.js";

const sql = Prisma.sql;
function noticeScope(c: Context) {
  return sql`n."institutionId"=${c.tenant}::uuid AND n."memberId"=${c.member}::uuid
 AND n."deliverAt"<=now() AND (n.until IS NULL OR n.until>now())
 AND (n."subjectId" IS NULL OR EXISTS (SELECT 1 FROM "AcademicAccess" x WHERE x."subjectId"=n."subjectId" AND x."memberId"=n."memberId"))
 AND (n."workspaceId" IS NULL OR EXISTS (SELECT 1 FROM "Workspace" w WHERE w.id=n."workspaceId" AND w.state IN ('RUNNING','SUSPENDED')))
 AND (n.kind<>'deadline.approaching' OR NOT EXISTS(SELECT 1 FROM "Attempt" t WHERE t."assignmentId"=n."assignmentId" AND t."memberId"=n."memberId"))`;
}
export function insights(db: DB) {
  const r = Router({ mergeParams: true }),
    run = scoped(db);
  r.get(
    "/notifications",
    run(undefined, async (c, q) => {
      const page = z.coerce
        .number()
        .int()
        .min(1)
        .max(10000)
        .default(1)
        .parse(q.query.page);
      const rows = await c.tx.$queryRaw(
        sql`SELECT n.id,n.kind,n.message,n."assignmentId",n."attemptId",n."deliverAt",n."readAt" FROM "Notification" n WHERE ${noticeScope(c)} ORDER BY n."deliverAt" DESC,n.id LIMIT 21 OFFSET ${20 * (page - 1)}`,
      );
      const [count] = await c.tx.$queryRaw<{ unread: number }[]>(
        sql`SELECT count(*)::int AS unread FROM "Notification" n WHERE ${noticeScope(c)} AND n."readAt" IS NULL`,
      );
      return { rows, unread: count.unread };
    }),
  );
  r.patch(
    "/notifications/:id",
    run(undefined, async (c, q) => {
      const { read } = z.object({ read: z.boolean() }).parse(q.body);
      const changed = await c.tx.$executeRaw(
        sql`UPDATE "Notification" n SET "readAt"=${read ? new Date() : null} WHERE n.id=${id.parse(q.params.id)}::uuid AND ${noticeScope(c)}`,
      );
      if (!changed) throw new HttpError(404, "Notification not found");
    }),
  );
  r.post(
    "/announcements",
    run("academic.manage", async (c, q) => {
      const { message } = z
        .object({ message: z.string().trim().min(1).max(1200) })
        .parse(q.body);
      await c.tx
        .$executeRaw`INSERT INTO "Notification" ("institutionId","memberId",kind,message) SELECT "institutionId",id,'institution.announcement',${message} FROM "Membership" WHERE "institutionId"=${c.tenant}::uuid AND active`;
      await audit(c.tx, c.tenant, c.actor, "announcement.publish", c.tenant);
    }),
  );
  r.get(
    "/overview",
    run(undefined, async (c, q) => {
      const f = z
        .object({
          days: z.coerce.number().int().min(1).max(365).default(30),
          subject: id.optional(),
          batch: id.optional(),
        })
        .parse(q.query);
      const admin = c.permissions.has("academic.manage"),
        faculty = c.permissions.has("submission.review"),
        own = !admin && !faculty;
      const since = new Date(Date.now() - f.days * 86400000);
      const base = sql`WITH subjects AS (SELECT u.id,u.name,u."parentId" FROM "AcademicUnit" u WHERE u."institutionId"=${c.tenant}::uuid AND u.kind='SUBJECT'
 AND (${admin} OR EXISTS(SELECT 1 FROM "AcademicAccess" x WHERE x."memberId"=${c.member}::uuid AND x."subjectId"=u.id))
 AND (${f.subject ?? null}::uuid IS NULL OR u.id=${f.subject ?? null}::uuid) AND (${f.batch ?? null}::uuid IS NULL OR u."parentId"=${f.batch ?? null}::uuid)),
 assignments AS (SELECT a.id,a."dueAt",v.title,s.id AS subject,s.name AS subject_name,s."parentId" AS parent FROM "PracticalAssignment" a JOIN "PracticalVersion" v ON v.id=a."versionId" JOIN "Practical" p ON p.id=v."practicalId" JOIN subjects s ON s.id=p."subjectId"),
 attempts AS (SELECT t.* FROM "Attempt" t JOIN assignments a ON a.id=t."assignmentId" WHERE (NOT ${own} OR t."memberId"=${c.member}::uuid) AND t."submittedAt">=${since}),
 grades AS (SELECT DISTINCT ON(g."attemptId") g.* FROM "GradeRevision" g JOIN attempts t ON t.id=g."attemptId" WHERE (NOT ${own} OR g.state IN ('PUBLISHED','RESUBMISSION_REQUESTED')) ORDER BY g."attemptId",g.revision DESC),
 sessions AS (SELECT l.* FROM "LabSession" l JOIN assignments a ON a.id=l."assignmentId"),
 attendance AS (SELECT d.* FROM "Attendance" d JOIN sessions l ON l.id=d."sessionId" WHERE (NOT ${own} OR d."memberId"=${c.member}::uuid) AND l."startsAt">=${since}),
 work AS (SELECT w.* FROM "Workspace" w JOIN sessions l ON l.id=w."sessionId" WHERE (NOT ${own} OR w."memberId"=${c.member}::uuid) AND w."cleanedAt" IS NULL)`;
      const [totals] = await c.tx.$queryRaw<
        object[]
      >(sql`${base} SELECT (SELECT count(*)::int FROM subjects) subjects,(SELECT count(*)::int FROM assignments) practicals,
 (SELECT count(*)::int FROM sessions WHERE "startsAt" BETWEEN ${since} AND now()) sessions,
 (SELECT count(*)::int FROM attempts) submissions,(SELECT count(*)::int FROM work) workspaces,
 (SELECT count(*)::int FROM attempts t WHERE NOT EXISTS(SELECT 1 FROM grades g WHERE g."attemptId"=t.id AND g.state IN ('FINAL','PUBLISHED'))) pending,
 (SELECT count(*)::int FROM grades WHERE state='PUBLISHED') published,
 (SELECT round(avg(100.0*points/maximum),1)::float FROM grades WHERE state='PUBLISHED') performance,
 (SELECT round(avg(CASE WHEN status IN ('PRESENT','LATE') THEN 100 ELSE 0 END),1)::float FROM attendance WHERE status<>'EXCUSED') attendance,
 (SELECT round(avg(extract(epoch FROM (g."createdAt"-t."submittedAt"))/3600),1)::float FROM grades g JOIN attempts t ON t.id=g."attemptId" WHERE g.state='PUBLISHED') AS "turnaroundHours"`);
      const deadlines = await c.tx.$queryRaw(
        sql`${base} SELECT a.id,a.title,a."dueAt",a.subject_name AS subject FROM assignments a WHERE a."dueAt">now() AND (NOT ${own} OR NOT EXISTS(SELECT 1 FROM "Attempt" t WHERE t."assignmentId"=a.id AND t."memberId"=${c.member}::uuid)) ORDER BY a."dueAt" LIMIT 12`,
      );
      const upcoming = await c.tx.$queryRaw(
        sql`${base} SELECT l.id,l."assignmentId",a.title,l."startsAt",l.state FROM sessions l JOIN assignments a ON a.id=l."assignmentId" WHERE l."endsAt">now() AND l.state<>'COMPLETED' ORDER BY l."startsAt" LIMIT 12`,
      );
      const feedback = await c.tx.$queryRaw(
        sql`${base} SELECT g."assignmentId",g."attemptId",a.title,g.points::float,g.maximum,g.feedback,g.state FROM grades g JOIN assignments a ON a.id=g."assignmentId" ORDER BY g."createdAt" DESC LIMIT 8`,
      );
      const trend = await c.tx.$queryRaw(
        sql`${base} SELECT to_char(date_trunc('week',"submittedAt"),'YYYY-MM-DD') AS week,count(*)::int AS submissions FROM attempts GROUP BY 1 ORDER BY 1`,
      );
      const performance = await c.tx.$queryRaw(
        sql`${base} SELECT a.subject_name AS subject,coalesce(b.name,'—') AS cohort,count(*)::int AS submissions, round(avg(g.points*100/g.maximum) FILTER(WHERE g.state='PUBLISHED'),1)::float AS percentage FROM attempts t JOIN assignments a ON a.id=t."assignmentId" LEFT JOIN grades g ON g."attemptId"=t.id LEFT JOIN "AcademicUnit" b ON b.id=a.parent GROUP BY a.subject_name,b.name ORDER BY submissions DESC LIMIT 30`,
      );
      const [activity] = await c.tx.$queryRaw<
        object[]
      >(sql`${base}, expected AS (
        SELECT a.id,m.id AS member FROM assignments a JOIN "AcademicAccess" x ON x."subjectId"=a.subject JOIN "Membership" m ON m.id=x."memberId" AND m.active AND m."roleName"='STUDENT'
        WHERE a."dueAt" BETWEEN ${since} AND now() AND (NOT ${own} OR m.id=${c.member}::uuid)),
        counts AS (SELECT count(*)::int AS expected,count(*) FILTER(WHERE EXISTS(SELECT 1 FROM "Attempt" t WHERE t."assignmentId"=e.id AND t."memberId"=e.member))::int AS completed FROM expected e)
        SELECT counts.*, (SELECT count(DISTINCT "memberId")::int FROM attempts) AS engaged,
        (SELECT round(avg(CASE WHEN result->>'passed'='true' THEN 100 ELSE 0 END),1)::float FROM "EvaluationRun" r JOIN attempts t ON t.id=r."attemptId" CROSS JOIN LATERAL jsonb_array_elements(r.results) result WHERE r.state='COMPLETE' AND (NOT ${own} OR EXISTS (SELECT 1 FROM "GradeRevision" g WHERE g."attemptId"=t.id AND g.state='PUBLISHED' AND g."createdAt">=r."endedAt"))) AS "testPass"
        FROM counts`);
      const attendanceTrend = await c.tx.$queryRaw(
        sql`${base} SELECT to_char(date_trunc('week',l."startsAt"),'YYYY-MM-DD') AS week,count(*)::int AS records, round(avg(CASE WHEN d.status IN ('PRESENT','LATE') THEN 100 ELSE 0 END),1)::float AS percentage FROM attendance d JOIN sessions l ON l.id=d."sessionId" WHERE d.status<>'EXCUSED' GROUP BY 1 ORDER BY 1`,
      );
      const workload = own
        ? []
        : await c.tx.$queryRaw(
            sql`${base} SELECT ac.name,count(*)::int AS reviews FROM grades g JOIN "Membership" m ON m.id=g."evaluatorId" JOIN "Account" ac ON ac.id=m."accountId" GROUP BY m.id,ac.name ORDER BY reviews DESC LIMIT 20`,
          );
      const people = admin
        ? await c.tx.membership.groupBy({
            by: ["roleName"],
            where: { institutionId: c.tenant, active: true },
            _count: true,
          })
        : [];
      const structure = admin
        ? await c.tx.academicUnit.groupBy({
            by: ["kind"],
            where: { institutionId: c.tenant },
            _count: true,
          })
        : [];
      return {
        activity,
        attendanceTrend,
        workload,
        totals,
        deadlines,
        upcoming,
        feedback,
        trend,
        performance,
        people,
        structure,
      };
    }),
  );
  return r;
}
