import { Router } from "express";
import { z } from "zod";
import { id, type DB } from "./contracts.js";
import { scoped } from "./scoped.js";

export function reviewQueue(db: DB) {
  const r = Router({ mergeParams: true });
  r.get("/teaching-batches",scoped(db)("submission.review",async c=>c.tx.academicUnit.findMany({
    where:{institutionId:c.tenant,kind:"BATCH",children:{some:{kind:"SUBJECT",assignments:{some:{institutionId:c.tenant,memberId:c.member}}}}},
    select:{id:true,name:true},orderBy:{name:"asc"}
  })));
  r.get(
    "/review-queue",
    scoped(db)("submission.review", async (c, q) => {
      const f = z
        .object({
          subject: id.optional(),
          batch: id.optional(),
          student: z.string().max(100).default(""),
          state: z
            .enum([
              "PENDING",
              "DRAFT",
              "FINAL",
              "PUBLISHED",
              "RESUBMISSION_REQUESTED",
            ])
            .optional(),
          page: z.coerce.number().int().min(1).max(10000).default(1),
          order: z.enum(["oldest", "newest"]).default("newest"),
        })
        .parse(q.query);
      return c.tx
        .$queryRaw`SELECT t.id,t."assignmentId",t."submittedAt",ac.name AS student,v.title,u.name AS subject,coalesce(g.state::text,'PENDING') AS state
 FROM "Attempt" t JOIN "PracticalAssignment" a ON a.id=t."assignmentId"
 JOIN "PracticalVersion" v ON v.id=a."versionId" JOIN "Practical" p ON p.id=v."practicalId"
 JOIN "AcademicUnit" u ON u.id=p."subjectId" JOIN "AcademicAccess" x ON x."subjectId"=u.id AND x."memberId"=${c.member}::uuid
 JOIN "Membership" m ON m.id=t."memberId" JOIN "Account" ac ON ac.id=m."accountId"
 LEFT JOIN LATERAL (SELECT state FROM "GradeRevision" WHERE "attemptId"=t.id ORDER BY revision DESC LIMIT 1) g ON true
 WHERE t."institutionId"=${c.tenant}::uuid AND (${f.subject ?? null}::uuid IS NULL OR u.id=${f.subject ?? null}::uuid)
 AND (${f.batch ?? null}::uuid IS NULL OR u."parentId"=${f.batch ?? null}::uuid)
 AND strpos(lower(ac.name),lower(${f.student}))>0
 AND (${f.state ?? null}::text IS NULL OR coalesce(g.state::text,'PENDING')=${f.state ?? null})
 ORDER BY CASE WHEN ${f.order}='oldest' THEN t."submittedAt" END ASC,t."submittedAt" DESC,t.id LIMIT 21 OFFSET ${20 * (f.page - 1)}`;
    }),
  );
  return r;
}
