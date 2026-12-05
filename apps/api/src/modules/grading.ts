import { Router } from "express";
import { z } from "zod";
import { audit, HttpError, id, type DB } from "./contracts.js";
import { scoped } from "./scoped.js";
import { assignment, subjectAccess } from "./practicals/routes.js";

const criterion = z.object({
  name: z.string().trim().min(1).max(120),
  instructions: z.string().trim().max(2000).default(""),
  maximum: z.number().int().min(1).max(1000),
  weight: z.number().int().min(1).max(100),
});
const criteria = z
  .array(criterion)
  .min(1)
  .max(20)
  .refine(
    (items) =>
      items.reduce((sum, item) => sum + item.weight, 0) === 100 &&
      new Set(items.map((item) => item.name.toLowerCase())).size ===
        items.length,
    "Use unique criteria with weights totaling 100%",
  );
const definition = z.object({
  name: z.string().trim().min(1).max(160),
  criteria,
});
const revision = z.number().int().nonnegative();
const grading = z.object({
  rubricId: id,
  revision,
  state: z.enum(["DRAFT", "FINAL", "PUBLISHED", "RESUBMISSION_REQUESTED"]),
  scores: z.array(z.number().min(0).max(1000)).max(20),
  feedback: z.string().trim().max(8000),
  privateNotes: z.string().trim().max(8000).default(""),
});
export function calculate(items: z.infer<typeof criteria>, scores: number[]) {
  if (
    scores.length !== items.length ||
    items.some((item, i) => scores[i] > item.maximum)
  )
    throw new HttpError(422, "Supply one valid mark per criterion");
  const maximum = items.reduce((sum, item) => sum + item.maximum, 0);
  const percentage = items.reduce(
    (sum, item, i) => sum + (item.weight * scores[i]) / item.maximum,
    0,
  );
  return { maximum, points: Math.round(maximum * percentage) / 100 };
}
export function gradingRoutes(db: DB) {
  const router = Router({ mergeParams: true }),
    run = scoped(db);
  router.get(
    "/subjects/:subject/rubrics",
    run("submission.review", async (c, q) => {
      const subjectId = id.parse(q.params.subject);
      await subjectAccess(c, subjectId);
      return c.tx.rubric.findMany({
        where: { institutionId: c.tenant, subjectId },
        orderBy: { name: "asc" },
      });
    }),
  );
  router.post(
    "/subjects/:subject/rubrics",
    run("submission.review", async (c, q) => {
      const subjectId = id.parse(q.params.subject);
      await subjectAccess(c, subjectId);
      const row = await c.tx.rubric.create({
        data: {
          ...definition.parse(q.body),
          subjectId,
          institutionId: c.tenant,
          authorId: c.member,
        },
      });
      await audit(c.tx, c.tenant, c.actor, "rubric.create", row.id);
      return row;
    }),
  );
  router.patch(
    "/rubrics/:key",
    run("submission.review", async (c, q) => {
      const row = await c.tx.rubric.findFirstOrThrow({
        where: {
          institutionId: c.tenant,
          id: id.parse(q.params.key),
          authorId: c.member,
        },
      });
      await subjectAccess(c, row.subjectId);
      const body = definition
        .extend({ revision, publish: z.boolean() })
        .parse(q.body);
      const changed = await c.tx.rubric.updateMany({
        where: { id: row.id, published: false, revision: body.revision },
        data: {
          name: body.name,
          criteria: body.criteria,
          published: body.publish,
          revision: { increment: 1 },
        },
      });
      if (!changed.count)
        throw new HttpError(409, "Rubric was published or changed");
      await audit(
        c.tx,
        c.tenant,
        c.actor,
        body.publish ? "rubric.publish" : "rubric.edit",
        row.id,
      );
      return { revision: row.revision + 1 };
    }),
  );
  const path = "/practicals/:key/attempts/:attempt/grades";
  router.get(
    path,
    run(undefined, async (c, q) => {
      const a = await assignment(c, id.parse(q.params.key)),
        faculty = c.permissions.has("submission.review");
      if (!faculty && !c.permissions.has("submission.create"))
        throw new HttpError(403, "Permission denied");
      const attempt = await c.tx.attempt.findFirstOrThrow({
        where: {
          id: id.parse(q.params.attempt),
          assignmentId: a.id,
          institutionId: c.tenant,
          ...(faculty ? {} : { memberId: c.member }),
        },
      });
      return c.tx.gradeRevision.findMany({
        where: {
          attemptId: attempt.id,
          institutionId: c.tenant,
          ...(faculty
            ? {}
            : {
                state: {
                  in: ["PUBLISHED", "RESUBMISSION_REQUESTED"] as (
                    "PUBLISHED" | "RESUBMISSION_REQUESTED"
                  )[],
                },
              }),
        },
        orderBy: { revision: "desc" },
        select: {
          id: true,
          revision: true,
          state: true,
          points: true,
          maximum: true,
          feedback: true,
          scores: true,
          createdAt: true,
          privateNotes: faculty,
          rubric: { select: { id: true, name: true, criteria: true } },
          evaluator: { select: { account: { select: { name: true } } } },
        },
      });
    }),
  );
  router.post(
    path,
    run("submission.review", async (c, q) => {
      const a = await assignment(c, id.parse(q.params.key)),
        body = grading.parse(q.body);
      const attempt = await c.tx.attempt.findFirstOrThrow({
        where: {
          id: id.parse(q.params.attempt),
          assignmentId: a.id,
          institutionId: c.tenant,
        },
      });
      const rubric = await c.tx.rubric.findFirstOrThrow({
        where: {
          institutionId: c.tenant,
          id: body.rubricId,
          subjectId: a.version.practical.subjectId,
          published: true,
        },
      });
      const prior = await c.tx.gradeRevision.findFirst({
        where: { attemptId: attempt.id },
        orderBy: { revision: "desc" },
      });
      if ((prior?.revision ?? 0) !== body.revision)
        throw new HttpError(409, "Grade changed. Reload the evaluation.");
      if (body.state === "PUBLISHED" && prior?.state !== "FINAL")
        throw new HttpError(409, "Finalize marks before publishing");
      if (
        prior?.state === "FINAL" &&
        body.state !== "PUBLISHED" &&
        body.state !== "DRAFT"
      )
        throw new HttpError(409, "Publish or reopen the evaluation");
      if (
        body.state === "PUBLISHED" &&
        prior &&
        (prior.rubricId !== rubric.id ||
          JSON.stringify(prior.scores) !== JSON.stringify(body.scores) ||
          prior.feedback !== body.feedback ||
          prior.privateNotes !== body.privateNotes)
      )
        throw new HttpError(
          409,
          "Reopen the grade before changing final marks",
        );
      if (body.state === "RESUBMISSION_REQUESTED") {
        const count = await c.tx.attempt.count({
          where: { assignmentId: a.id, memberId: attempt.memberId },
        });
        const policy = z
          .object({ maxAttempts: z.number() })
          .parse(a.version.policy);
        if (
          count >= policy.maxAttempts ||
          a.dueAt <= new Date() ||
          !body.feedback
        )
          throw new HttpError(
            409,
            "Resubmission requires feedback, an open deadline and a remaining attempt",
          );
      }
      const totals = calculate(criteria.parse(rubric.criteria), body.scores);
      const row = await c.tx.gradeRevision.create({
        data: {
          ...body,
          ...totals,
          revision: body.revision + 1,
          institutionId: c.tenant,
          assignmentId: a.id,
          memberId: attempt.memberId,
          attemptId: attempt.id,
          evaluatorId: c.member,
        },
      });
      await audit(
        c.tx,
        c.tenant,
        c.actor,
        "evaluation." + body.state.toLowerCase(),
        row.id,
      );
      return { id: row.id, revision: row.revision, state: row.state };
    }),
  );
  return router;
}
