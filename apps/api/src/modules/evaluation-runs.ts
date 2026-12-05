import { Router } from "express";
import { z } from "zod";
import { id, HttpError, audit, type DB } from "./contracts.js";
import { scoped } from "./scoped.js";
import { assignment } from "./practicals/routes.js";
export const cases = z
  .array(
    z.object({
      name: z.string().trim().min(1).max(100),
      input: z.string().max(4000),
      expected: z.string().max(4000),
      marks: z.number().int().positive().max(100),
    }),
  )
  .min(1)
  .max(8);
export function evaluationRuns(db: DB) {
  const r = Router({ mergeParams: true }),
    run = scoped(db),
    plan = "/practicals/:key/test-plans",
    runs = "/practicals/:key/attempts/:attempt/runs";
  r.post(
    plan,
    run("submission.review", async (c, q) => {
      const a = await assignment(c, id.parse(q.params.key));
      if (a.version.mode === "FILE_UPLOAD")
        throw new HttpError(
          422,
          "Automated checks require a workspace snapshot",
        );
      const row = await c.tx.testPlan.create({
        data: {
          institutionId: c.tenant,
          assignmentId: a.id,
          authorId: c.member,
          cases: cases.parse(q.body.cases),
        },
      });
      await audit(c.tx, c.tenant, c.actor, "evaluation.plan", row.id);
      return row;
    }),
  );
  r.get(
    plan,
    run("submission.review", async (c, q) => {
      const a = await assignment(c, id.parse(q.params.key));
      return c.tx.testPlan.findMany({
        where: { institutionId: c.tenant, assignmentId: a.id },
        orderBy: { createdAt: "desc" },
        take: 20,
      });
    }),
  );
  r.post(
    runs,
    run(
      "submission.review",
      async (c, q) => {
        const a = await assignment(c, id.parse(q.params.key)),
          attempt = await c.tx.attempt.findFirstOrThrow({
            where: {
              institutionId: c.tenant,
              assignmentId: a.id,
              id: id.parse(q.params.attempt),
              workspaceSnapshot: { isNot: null },
            },
          });
        const plan = await c.tx.testPlan.findFirstOrThrow({
          where: {
            institutionId: c.tenant,
            assignmentId: a.id,
            id: id.parse(q.body.planId),
          },
        });
        if (
          (await c.tx.evaluationRun.count({
            where: {
              institutionId: c.tenant,
              state: { in: ["RUNNING", "QUEUED"] },
            },
          })) >= 8
        )
          throw new HttpError(429, "Evaluation queue is full");
        const row = await c.tx.evaluationRun.create({
          data: {
            institutionId: c.tenant,
            assignmentId: a.id,
            attemptId: attempt.id,
            memberId: attempt.memberId,
            requesterId: c.member,
            planId: plan.id,
          },
        });
        await audit(c.tx, c.tenant, c.actor, "evaluation.queue", row.id);
        return row;
      },
      true,
    ),
  );
  r.get(
    runs,
    run(undefined, async (c, q) => {
      const a = await assignment(c, id.parse(q.params.key)),
        faculty = c.permissions.has("submission.review");
      const attempt = await c.tx.attempt.findFirstOrThrow({
        where: {
          institutionId: c.tenant,
          id: id.parse(q.params.attempt),
          assignmentId: a.id,
          ...(faculty ? {} : { memberId: c.member }),
        },
      });
      const publication = faculty
        ? null
        : await c.tx.gradeRevision.findFirst({
            where: { attemptId: attempt.id, state: "PUBLISHED" },
            orderBy: { revision: "desc" },
            select: { createdAt: true },
          });
      if (!faculty && !publication) return [];
      return c.tx.evaluationRun.findMany({
        where: {
          institutionId: c.tenant,
          attemptId: attempt.id,
          ...(faculty
            ? {}
            : {
                state: "COMPLETE" as const,
                endedAt: { lte: publication!.createdAt },
              }),
        },
        orderBy: { createdAt: "desc" },
        take: 20,
      });
    }),
  );
  return r;
}
