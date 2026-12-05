import { Router } from "express";
import { z } from "zod";
import { scoped, type Context } from "../scoped.js";
import { audit, id, HttpError, type DB } from "../contracts.js";
import { assignment } from "./routes.js";
import { metadata, checkFile, policy } from "./policy.js";
import type { ObjectStore } from "./storage.js";
const fields = {
  id: true,
  filename: true,
  mime: true,
  bytes: true,
  state: true,
  detail: true,
  checksum: true,
  createdAt: true,
} as const;
const files = {
  workspaceSnapshot: { select: { fileCount: true, bytes: true } },
  files: { select: { artifact: { select: fields } } },
} as const;
function open(due: Date) {
  if (due.getTime() <= Date.now())
    throw new HttpError(409, "Assignment deadline has passed");
}
export function artifactRoutes(db: DB, store: () => ObjectStore) {
  const r = Router({ mergeParams: true }),
    run = scoped(db);
  const mine = (c: Context, assignmentId: string) => ({
    institutionId: c.tenant,
    assignmentId,
    memberId: c.member,
  });
  r.get(
    "/practicals/:key/uploads",
    run("submission.create", async (c, q) => {
      const a = await assignment(c, id.parse(q.params.key));
      return c.tx.artifact.findMany({
        where: { ...mine(c, a.id), state: { not: "REMOVED" }, evidence: null },
        select: fields,
        orderBy: { createdAt: "asc" },
      });
    }),
  );
  r.post(
    "/practicals/:key/uploads",
    run(
      "submission.create",
      async (c, q) => {
        const a = await assignment(c, id.parse(q.params.key));
        open(a.dueAt);
        const p = policy.parse(a.version.policy);
        if (p.configuration.mode === "BROWSER_WORKSPACE")
          throw new HttpError(
            422,
            "This practical does not accept file uploads",
          );
        const file = metadata.parse(q.body),
          rule = p.configuration.files;
        checkFile(file);
        const recent = await c.tx.artifact.count({
          where: {
            institutionId: c.tenant,
            memberId: c.member,
            createdAt: { gte: new Date(Date.now() - 60000) },
          },
        });
        if (recent >= 30)
          throw new HttpError(
            429,
            "Upload limit reached. Try again in a minute.",
          );
        const where = mine(c, a.id),
          existing = await c.tx.artifact.aggregate({
            where: {
              ...where,
              evidence: null,
              state: { in: ["PENDING_UPLOAD", "SCANNING", "CLEAN"] },
            },
            _count: true,
            _sum: { bytes: true },
          });
        if (
          existing._count >= rule.maxFiles ||
          (existing._sum.bytes ?? 0) + file.bytes > rule.maxTotalBytes
        )
          throw new HttpError(
            422,
            "Remove a draft file to stay within the upload limit",
          );
        if ((await c.tx.attempt.count({ where })) >= p.maxAttempts)
          throw new HttpError(409, "Attempt limit reached");
        const expiresAt = new Date(
          Math.min(Date.now() + 300000, a.dueAt.getTime()),
        );
        const artifact = await c.tx.artifact.create({
          data: { ...where, ...file, expiresAt },
        });
        const signed = await store().upload(
          artifact.id,
          file.mime,
          file.bytes,
          expiresAt,
        );
        await audit(c.tx, c.tenant, c.actor, "artifact.intent", artifact.id);
        return { id: artifact.id, ...signed };
      },
      true,
    ),
  );
  r.post(
    "/practicals/:key/uploads/:file/finalize",
    run(
      "submission.create",
      async (c, q) => {
        const a = await assignment(c, id.parse(q.params.key));
        open(a.dueAt);
        const f = await c.tx.artifact.findFirstOrThrow({
          where: {
            ...mine(c, a.id),
            id: id.parse(q.params.file),
            evidence: null,
          },
        });
        if (f.state !== "PENDING_UPLOAD") return { state: f.state };
        if (f.expiresAt.getTime() <= Date.now())
          throw new HttpError(409, "Upload intent expired");
        const storage = store();
        let stat;
        try {
          stat = await storage.client.statObject(
            storage.bucket,
            "incoming/" + f.id,
          );
        } catch (e) {
          if (
            (e as { code?: string }).code === "NotFound" ||
            (e as { code?: string }).code === "NoSuchKey"
          )
            throw new HttpError(409, "Upload has not arrived");
          throw e;
        }
        const valid = stat.size === f.bytes;
        const updated = await c.tx.artifact.update({
          where: { id: f.id },
          data: {
            state: valid ? "SCANNING" : "REJECTED",
            detail: valid ? null : "Object size mismatch",
          },
          select: fields,
        });
        await audit(c.tx, c.tenant, c.actor, "artifact.finalize", f.id);
        return updated;
      },
      true,
    ),
  );
  r.delete(
    "/practicals/:key/uploads/:file",
    run("submission.create", async (c, q) => {
      const a = await assignment(c, id.parse(q.params.key));
      const result = await c.tx.artifact.updateMany({
        where: {
          ...mine(c, a.id),
          id: id.parse(q.params.file),
          evidence: null,
        },
        data: { state: "REMOVED" },
      });
      if (!result.count) throw new HttpError(404, "Draft artifact not found");
    }),
  );
  r.get(
    "/practicals/:key/attempts",
    run(undefined, async (c, q) => {
      const a = await assignment(c, id.parse(q.params.key));
      const reviewer = c.permissions.has("submission.review");
      if (!reviewer && !c.permissions.has("submission.create"))
        throw new HttpError(403, "Permission denied");
      const attempts = await c.tx.attempt.findMany({
        where: {
          institutionId: c.tenant,
          assignmentId: a.id,
          ...(reviewer ? {} : { memberId: c.member }),
        },
        include: {
          ...files,
          grades: {
            take: 1,
            orderBy: { revision: "desc" },
            select: { state: true },
          },
          member: { select: { account: { select: { name: true } } } },
        },
        orderBy: { submittedAt: "desc" },
      });
      return attempts.map(({ grades, ...attempt }) => ({
        ...attempt,
        evaluationStatus:
          grades[0]?.state === "FINAL" || grades[0]?.state === "DRAFT"
            ? "Under evaluation"
            : grades[0]?.state === "PUBLISHED"
              ? "Published"
              : grades[0]?.state === "RESUBMISSION_REQUESTED"
                ? "Resubmission requested"
                : "Pending review",
      }));
    }),
  );
  r.post(
    "/practicals/:key/attempts",
    run("submission.create", async (c, q) => {
      const a = await assignment(c, id.parse(q.params.key)),
        where = mine(c, a.id);
      const body = z
        .object({ requestId: id, artifactIds: z.array(id).min(1).max(8) })
        .parse(q.body);
      const prior = await c.tx.attempt.findFirst({
        where: { ...where, requestId: body.requestId },
        include: files,
      });
      if (prior) return prior;
      open(a.dueAt);
      const p = policy.parse(a.version.policy);
      if (p.configuration.mode !== "FILE_UPLOAD")
        throw new HttpError(
          409,
          "Workspace evidence is required for this mode",
        );
      const artifacts = await c.tx.artifact.findMany({
        where: {
          ...where,
          id: { in: body.artifactIds },
          state: "CLEAN",
          evidence: null,
        },
      });
      if (
        artifacts.length !== body.artifactIds.length ||
        artifacts.length > p.configuration.files.maxFiles ||
        artifacts.reduce((n, f) => n + f.bytes, 0) >
          p.configuration.files.maxTotalBytes
      )
        throw new HttpError(
          422,
          "Select clean, unsubmitted files within the policy",
        );
      const number = (await c.tx.attempt.count({ where })) + 1;
      if (number > p.maxAttempts)
        throw new HttpError(409, "Attempt limit reached");
      const row = await c.tx.attempt.create({
        data: { ...where, number, requestId: body.requestId },
      });
      await c.tx.attemptFile.createMany({
        data: artifacts.map((f) => ({
          ...where,
          attemptId: row.id,
          artifactId: f.id,
        })),
      });
      await audit(c.tx, c.tenant, c.actor, "submission.finalize", row.id);
      return c.tx.attempt.findUniqueOrThrow({
        where: { id: row.id },
        include: files,
      });
    }),
  );
  r.post(
    "/practicals/:key/evidence/:file/download",
    run(undefined, async (c, q) => {
      const a = await assignment(c, id.parse(q.params.key));
      const review = c.permissions.has("submission.review");
      if (!review && !c.permissions.has("submission.create"))
        throw new HttpError(403, "Permission denied");
      const f = await c.tx.artifact.findFirstOrThrow({
        where: {
          institutionId: c.tenant,
          assignmentId: a.id,
          id: id.parse(q.params.file),
          state: "CLEAN",
          evidence: { isNot: null },
          ...(review ? {} : { memberId: c.member }),
        },
      });
      await audit(c.tx, c.tenant, c.actor, "artifact.download", f.id);
      return { url: await store().download(f.id, f.checksum!, f.filename) };
    }),
  );
  r.post(
    "/practicals/:key/attempts/:attempt/workspace",
    run(undefined, async (c, q) => {
      const a = await assignment(c, id.parse(q.params.key));
      const review = c.permissions.has("submission.review");
      if (!review && !c.permissions.has("submission.create"))
        throw new HttpError(403, "Permission denied");
      const s = await c.tx.workspaceSnapshot.findFirstOrThrow({
        where: {
          institutionId: c.tenant,
          assignmentId: a.id,
          attemptId: id.parse(q.params.attempt),
          ...(review ? {} : { memberId: c.member }),
        },
      });
      await audit(c.tx, c.tenant, c.actor, "workspace.download", s.id);
      const storage = store();
      return {
        url: await storage.client.presignedGetObject(
          storage.bucket,
          "workspace/" + s.workspaceId + "/" + s.checksum,
          60,
          {
            "response-content-type": "application/octet-stream",
            "response-content-disposition":
              'attachment; filename="workspace.json"',
          },
        ),
      };
    }),
  );
  return r;
}
