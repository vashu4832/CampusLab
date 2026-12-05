import { Router } from "express";
import { z } from "zod";
import { audit, HttpError, id, type DB } from "../contracts.js";
import { scoped, type Context } from "../scoped.js";
import { draft } from "./policy.js";
import { artifactRoutes } from "./uploads.js";
import type { ObjectStore } from "./storage.js";
export async function subjectAccess(c: Context, subjectId: string) {
  await c.tx.academicAccess.findFirstOrThrow({
    where: {
      institutionId: c.tenant,
      memberId: c.member,
      subjectId,
      subject: { kind: "SUBJECT" },
    },
  });
}
export async function assignment(c: Context, key: string) {
  const a = await c.tx.practicalAssignment.findFirstOrThrow({
    where: { institutionId: c.tenant, id: key },
    include: {
      version: { include: { practical: { select: { subjectId: true } } } },
    },
  });
  await subjectAccess(c, a.version.practical.subjectId);
  return a;
}
export function practicalRoutes(db: DB, store: () => ObjectStore) {
  const r = Router({ mergeParams: true }),
    run = scoped(db);
  const scope = (c: Context) => ({
    institutionId: c.tenant,
    subject: {
      assignments: { some: { memberId: c.member, institutionId: c.tenant } },
    },
  });
  r.get(
    "/drafts",
    run("practical.manage", (c) =>
      c.tx.practical.findMany({ where: scope(c), orderBy: { title: "asc" } }),
    ),
  );
  r.post(
    "/drafts",
    run("practical.manage", async (c, req) => {
      const data = draft.extend({ subjectId: id }).parse(req.body);
      await subjectAccess(c, data.subjectId);
      const row = await c.tx.practical.create({
        data: {
          institutionId: c.tenant,
          subjectId: data.subjectId,
          authorId: c.member,
          title: data.title,
          instructions: data.instructions,
          mode: data.configuration.mode,
          policy: {
            configuration: data.configuration,
            maxAttempts: data.maxAttempts,
          },
        },
      });
      await audit(c.tx, c.tenant, c.actor, "practical.create", row.id);
      return row;
    }),
  );
  r.patch(
    "/drafts/:key",
    run("practical.manage", async (c, req) => {
      const data = draft
        .extend({ revision: z.number().int().positive() })
        .parse(req.body);
      const row = await c.tx.practical.findFirstOrThrow({
        where: { ...scope(c), id: id.parse(req.params.key) },
      });
      const changed = await c.tx.practical.updateMany({
        where: { id: row.id, institutionId: c.tenant, revision: data.revision },
        data: {
          revision: { increment: 1 },
          title: data.title,
          instructions: data.instructions,
          mode: data.configuration.mode,
          policy: {
            configuration: data.configuration,
            maxAttempts: data.maxAttempts,
          },
        },
      });
      if (!changed.count)
        throw new HttpError(409, "Draft changed; reload before editing");
      await audit(c.tx, c.tenant, c.actor, "practical.edit", row.id);
      return { revision: data.revision + 1 };
    }),
  );
  r.post(
    "/drafts/:key/publish",
    run("practical.manage", async (c, req) => {
      const data = z
        .object({
          revision: z.number().int().positive(),
          dueAt: z.iso.datetime(),
        })
        .parse(req.body);
      const row = await c.tx.practical.findFirstOrThrow({
        where: { id: id.parse(req.params.key), ...scope(c) },
      });
      if (row.revision !== data.revision)
        throw new HttpError(409, "Draft changed; reload before publishing");
      if (Date.parse(data.dueAt) <= Date.now())
        throw new HttpError(422, "Deadline must be in the future");
      const v = await c.tx.practicalVersion.create({
        data: {
          institutionId: c.tenant,
          practicalId: row.id,
          revision: row.revision,
          title: row.title,
          instructions: row.instructions,
          mode: row.mode,
          policy: row.policy!,
        },
      });
      const a = await c.tx.practicalAssignment.create({
        data: {
          institutionId: c.tenant,
          versionId: v.id,
          dueAt: new Date(data.dueAt),
        },
      });
      await audit(c.tx, c.tenant, c.actor, "practical.publish", v.id);
      return a;
    }),
  );
  r.get(
    "/practicals",
    run(undefined, async (c) => {
      if (
        !c.permissions.has("submission.create") &&
        !c.permissions.has("submission.review")
      )
        throw new HttpError(403, "Permission denied");
      return c.tx.practicalAssignment.findMany({
        where: { institutionId: c.tenant, version: { practical: scope(c) } },
        include: { version: {include:{practical:{select:{subjectId:true}}}} },
        orderBy: { dueAt: "asc" },
      });
    }),
  );
  r.use(artifactRoutes(db, store));
  return r;
}
