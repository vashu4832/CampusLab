import { scoped, type Context } from "./scoped.js";
import { parse } from "csv-parse/sync";
import { Router } from "express";
import { z } from "zod";
import bcrypt from "bcrypt";
import {
  audit,
  code,
  email,
  HttpError,
  id,
  name,
  password,
  role,
  type DB,
} from "./contracts.js";
import { AcademicKind } from "../generated/prisma/client.js";
const parents: Record<AcademicKind, AcademicKind[]> = {
  DEPARTMENT: [],
  PROGRAM: ["DEPARTMENT"],
  YEAR: ["PROGRAM"],
  SEMESTER: ["YEAR"],
  COURSE: ["SEMESTER"],
  SECTION: ["COURSE"],
  BATCH: ["SECTION"],
  SUBJECT: ["SECTION", "BATCH"],
};
const unitInput = z.object({
  kind: z.enum(AcademicKind),
  code,
  name,
  parentId: id.nullable().default(null),
});
const memberInput = z.object({
  name,
  email,
  role: role,
  password: password.optional(),
});
export function academics(db: DB) {
  const router = Router({ mergeParams: true });
  const run = scoped(db);
  function scope(c: Context) {
    if (c.permissions.has("academic.view.all")) return {};
    if (
      !c.permissions.has("subject.teach") &&
      !c.permissions.has("subject.study")
    )
      throw new HttpError(403, "Permission denied");
    return {
      kind: AcademicKind.SUBJECT,
      assignments: { some: { institutionId: c.tenant, memberId: c.member } },
    };
  }
  router.get(
    "/units",
    run(undefined, async (c) =>
      c.tx.academicUnit.findMany({
        where: { institutionId: c.tenant, ...scope(c) },
        orderBy: [{ kind: "asc" }, { code: "asc" }],
      }),
    ),
  );
  router.get(
    "/units/:id",
    run(undefined, async (c, r) =>
      c.tx.academicUnit.findFirstOrThrow({
        where: {
          institutionId: c.tenant,
          id: id.parse(r.params.id),
          ...scope(c),
        },
      }),
    ),
  );
  router.post(
    "/units",
    run("academic.manage", async (c, r) => {
      const data = unitInput.parse(r.body);
      const parent = data.parentId
        ? await c.tx.academicUnit.findFirstOrThrow({
            where: { institutionId: c.tenant, id: data.parentId },
          })
        : null;
      if (
        parent
          ? !parents[data.kind].includes(parent.kind)
          : data.kind !== "DEPARTMENT"
      )
        throw new HttpError(422, "Invalid academic parent");
      const unit = await c.tx.academicUnit.create({
        data: { ...data, institutionId: c.tenant },
      });
      await audit(c.tx, c.tenant, c.actor, "academic.create", unit.id);
      return unit;
    }),
  );
  router.patch(
    "/units/:id",
    run("academic.manage", async (c, r) => {
      const key = id.parse(r.params.id),
        data = z.object({ name, code }).parse(r.body);
      const unit = await c.tx.academicUnit.update({
        where: { institutionId_id: { institutionId: c.tenant, id: key } },
        data,
      });
      await audit(c.tx, c.tenant, c.actor, "academic.update", key);
      return unit;
    }),
  );
  router.get(
    "/members",
    run("user.manage", async (c) =>
      c.tx.membership.findMany({
        where: { institutionId: c.tenant },
        select: {
          id: true,
          roleName: true,
          active: true,
          account: { select: { name: true, email: true } },
        },
        orderBy: { account: { name: "asc" } },
      }),
    ),
  );
  async function provision(c: Context, data: z.infer<typeof memberInput>) {
    let account = await c.tx.account.findUnique({
      where: { email: data.email },
    });
    if (!account) {
      if (!data.password)
        throw new HttpError(422, "Initial password required for a new account");
      account = await c.tx.account.create({
        data: {
          email: data.email,
          name: data.name,
          passwordHash: await bcrypt.hash(data.password, 12),
        },
      });
    }
    const m = await c.tx.membership.create({
      data: {
        accountId: account.id,
        institutionId: c.tenant,
        roleName: data.role,
      },
    });
    await audit(c.tx, c.tenant, c.actor, "membership.create", m.id);
    return { id: m.id };
  }
  router.post(
    "/members",
    run("user.manage", async (c, r) => provision(c, memberInput.parse(r.body))),
  );
  router.post(
    "/members/import",
    run("user.manage", async (c, r) => {
      const { csv } = z
        .object({ csv: z.string().min(1).max(60000) })
        .parse(r.body);
      let rows: unknown[];
      try {
        rows = parse(csv, {
          bom: true,
          columns: true,
          skip_empty_lines: true,
          trim: true,
          max_record_size: 2048,
        });
      } catch {
        throw new HttpError(422, "Invalid CSV");
      }
      const parsed = z
        .array(
          memberInput
            .extend({
              role: z.enum(["FACULTY", "STUDENT"]),
              password: z.preprocess(
                (v) => (v === "" ? undefined : v),
                password.optional(),
              ),
            })
            .strict(),
        )
        .min(1)
        .max(25)
        .parse(rows);
      for (const row of parsed) await provision(c, row);
      return { imported: parsed.length };
    }),
  );
  router.patch(
    "/settings",
    run("academic.manage", async (c, r) => {
      const data = z.object({ name }).parse(r.body);
      const institution = await c.tx.institution.update({
        where: { id: c.tenant },
        data,
      });
      await audit(c.tx, c.tenant, c.actor, "institution.update", c.tenant);
      return institution;
    }),
  );
  router.patch(
    "/members/:id",
    run("user.manage", async (c, r) => {
      const key = id.parse(r.params.id),
        data = z.object({ roleName: role, active: z.boolean() }).parse(r.body);
      if (key === c.member)
        throw new HttpError(
          409,
          "Another administrator must change your membership",
        );
      const current = await c.tx.membership.findUniqueOrThrow({
        where: { institutionId_id: { institutionId: c.tenant, id: key } },
      });
      if (current.roleName !== data.roleName || !data.active)
        await c.tx.academicAccess.deleteMany({
          where: { institutionId: c.tenant, memberId: key },
        });
      await c.tx.membership.update({
        where: { institutionId_id: { institutionId: c.tenant, id: key } },
        data,
      });
      await audit(c.tx, c.tenant, c.actor, "membership.update", key);
    }),
  );
  router.get(
    "/assignments",
    run("academic.manage", async (c) =>
      c.tx.academicAccess.findMany({ where: { institutionId: c.tenant } }),
    ),
  );
  router.post(
    "/assignments",
    run("academic.manage", async (c, r) => {
      const data = z.object({ memberId: id, subjectId: id }).parse(r.body);
      const member = await c.tx.membership.findFirstOrThrow({
        where: { id: data.memberId, institutionId: c.tenant, active: true },
        include: { role: { include: { permissions: true } } },
      });
      if (
        !member.role.permissions.some((p) =>
          ["subject.teach", "subject.study"].includes(p.permission),
        )
      )
        throw new HttpError(422, "Select a faculty or student membership");
      await c.tx.academicUnit.findFirstOrThrow({
        where: { institutionId: c.tenant, id: data.subjectId, kind: "SUBJECT" },
      });
      const record = await c.tx.academicAccess.create({
        data: { institutionId: c.tenant, ...data },
      });
      await audit(
        c.tx,
        c.tenant,
        c.actor,
        "assignment.create." + data.memberId,
        data.subjectId,
      );
      return record;
    }),
  );
  router.delete(
    "/assignments/:member/:subject",
    run("academic.manage", async (c, r) => {
      const key = {
        institutionId: c.tenant,
        memberId: id.parse(r.params.member),
        subjectId: id.parse(r.params.subject),
      };
      await c.tx.academicAccess.delete({
        where: { institutionId_memberId_subjectId: key },
      });
      await audit(
        c.tx,
        c.tenant,
        c.actor,
        "assignment.remove." + key.memberId,
        key.subjectId,
      );
    }),
  );
  router.get(
    "/audit",
    run("audit.view", async (c) =>
      c.tx.auditEvent.findMany({
        where: { institutionId: c.tenant },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
    ),
  );
  return router;
}
