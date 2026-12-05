import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import bcrypt from "bcrypt";
import express from "express";
import { chromium } from "@playwright/test";
import { platform } from "../src/modules/platform.js";
import { SignJWT } from "jose";
describe.skipIf(process.env.PHASE1_TEST !== "1")(
  "Phase 1 Desktop acceptance",
  () => {
    let db: PrismaClient,
      server: Server,
      origin: string,
      a: string,
      b: string,
      admin: string,
      subject: string,
      other: string,
      faculty: string,
      student: string,
      facultyId: string,
      studentId: string;
    const run = randomUUID(),
      pass = "Campus-" + randomUUID(),
      mail = (name: string) => name + run + "@example.test";
    const secret = randomUUID(),
      refreshSecret = randomUUID();
    const jar = (res: Response) =>
      res.headers
        .getSetCookie()
        .map((s) => s.split(";")[0])
        .join("; ");
    const req = (
      path: string,
      method = "GET",
      body?: unknown,
      cookie = "",
      source = origin,
    ) =>
      fetch(origin + "/api" + path, {
        method,
        headers: {
          Origin: source,
          "X-CampusLab": "1",
          "Content-Type": "application/json",
          Cookie: cookie,
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    const login = async (name: string) => {
      const r = await req("/auth/login", "POST", {
        email: mail(name),
        password: pass,
      });
      expect(r.status).toBe(204);
      return jar(r);
    };
    const tenant = (p: string) => "/institutions/" + a + p;
    async function create(path: string, data: unknown) {
      const r = await req(tenant(path), "POST", data, admin);
      expect(r.status, await r.clone().text()).toBe(200);
      return r.json();
    }
    beforeAll(async () => {
      const url = new URL(process.env.DATABASE_URL!);
      if (
        url.host !== "127.0.0.1:15432" ||
        url.pathname !== "/campuslab_phase1_test"
      )
        throw Error("Test database required");
      db = new PrismaClient({
        adapter: new PrismaPg({ connectionString: url.href }),
      });
      const account = await db.account.create({
        data: {
          name: "Test administrator",
          email: mail("admin"),
          passwordHash: await bcrypt.hash(pass, 12),
        },
      });
      a = (
        await db.institution.create({
          data: {
            slug: "a-" + run,
            name: "Acceptance College",
            memberships: {
              create: { accountId: account.id, roleName: "ADMIN" },
            },
          },
        })
      ).id;
      b = (
        await db.institution.create({
          data: { slug: "b-" + run, name: "Other College" },
        })
      ).id;
      const app = express();
      server = app.listen(0, "127.0.0.1");
      await once(server, "listening");
      origin = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
      app.use(
        "/api",
        platform(
          db,
          {
            FRONTEND_ORIGIN: origin,
            ACCESS_SECRET: secret,
            REFRESH_SECRET: refreshSecret,
          },
          async () => true,
        ),
      );
      app.use(express.static(resolve("apps/web/dist")));
      admin = await login("admin");
    }, 30000);
    afterAll(async () => {
      await new Promise<void>((ok) => server?.close(() => ok()));
      await db?.$disconnect();
    });
    it("denies invalid credentials, CSRF, tampered, expired and wrongly typed tokens", async () => {
      expect(
        (
          await req("/auth/login", "POST", {
            email: mail("admin"),
            password: "invalid",
          })
        ).status,
      ).toBe(401);
      expect(
        (
          await req(
            "/auth/logout",
            "POST",
            undefined,
            admin,
            "https://other.example",
          )
        ).status,
      ).toBe(403);
      expect(
        (
          await fetch(origin + "/api/auth/logout", {
            method: "POST",
            headers: { Origin: origin, Cookie: admin },
          })
        ).status,
      ).toBe(403);
      expect(
        (await req("/me", "GET", undefined, "cl_14000_access=invalid")).status,
      ).toBe(401);
      const refresh = admin.split("; ")[1].split("=")[1];
      expect(
        (await req("/me", "GET", undefined, "cl_14000_access=" + refresh))
          .status,
      ).toBe(401);
      const account = await db.account.findUniqueOrThrow({
          where: { email: mail("admin") },
        }),
        session = await db.refreshSession.findFirstOrThrow({
          where: { accountId: account.id },
        });
      const expired = await new SignJWT({ sid: session.id })
        .setProtectedHeader({ alg: "HS256", typ: "access+jwt" })
        .setSubject(account.id)
        .setAudience("campuslab-access")
        .setIssuer("campuslab")
        .setIssuedAt()
        .setJti(randomUUID())
        .setExpirationTime(Math.floor(Date.now() / 1000) - 20)
        .sign(Buffer.from(secret));
      expect(
        (await req("/me", "GET", undefined, "cl_14000_access=" + expired))
          .status,
      ).toBe(401);
    });
    it("rotates refresh tokens, revokes on reuse, and ends the session on logout", async () => {
      const first = await login("admin"),
        response = await req("/auth/refresh", "POST", undefined, first);
      expect(response.status).toBe(204);
      const rotated = jar(response);
      expect(rotated).not.toBe(first);
      expect((await req("/me", "GET", undefined, rotated)).status).toBe(200);
      expect(
        (await req("/auth/refresh", "POST", undefined, first)).status,
      ).toBe(401);
      expect((await req("/me", "GET", undefined, rotated)).status).toBe(401);
      const second = await login("admin");
      expect(
        (await req("/auth/logout", "POST", undefined, second)).status,
      ).toBe(204);
      expect(
        (await req("/auth/refresh", "POST", undefined, second)).status,
      ).toBe(401);
    });
    it("configures a hierarchy, provisions accounts, enrolls a student and assigns a teacher", async () => {
      let parentId = null;
      for (const kind of [
        "DEPARTMENT",
        "PROGRAM",
        "YEAR",
        "SEMESTER",
        "COURSE",
        "SECTION",
      ]) {
        parentId = (
          await create("/units", { kind, name: kind, code: kind, parentId })
        ).id;
      }
      subject = (
        await create("/units", {
          kind: "SUBJECT",
          name: "Systems laboratory",
          code: "SYS",
          parentId,
        })
      ).id;
      other = (
        await create("/units", {
          kind: "SUBJECT",
          name: "Private subject",
          code: "OTHER",
          parentId,
        })
      ).id;
      const f = await create("/members", {
        email: mail("faculty"),
        name: "Instructor",
        role: "FACULTY",
        password: pass,
      });
      facultyId = f.id;
      studentId = (
        await create("/members", {
          email: mail("student"),
          name: "Student",
          role: "STUDENT",
          password: pass,
        })
      ).id;
      await create("/assignments", { memberId: facultyId, subjectId: subject });
      await create("/assignments", { memberId: studentId, subjectId: other });
      faculty = await login("faculty");
      student = await login("student");
      expect(
        (await (await req(tenant("/audit"), "GET", undefined, admin)).json())
          .length,
      ).toBeGreaterThan(10);
    }, 30000);
    it("enforces tenant, faculty and student scopes, including direct resource URLs and disabled memberships", async () => {
      for (const [cookie, allowed, denied] of [
        [faculty, subject, other],
        [student, other, subject],
      ]) {
        expect(
          (
            await (await req(tenant("/units"), "GET", undefined, cookie)).json()
          ).map((u: { id: string }) => u.id),
        ).toEqual([allowed]);
        expect(
          (await req(tenant("/units/" + denied), "GET", undefined, cookie))
            .status,
        ).toBe(404);
        expect(
          (await req(tenant("/members"), "GET", undefined, cookie)).status,
        ).toBe(403);
        expect(
          (
            await req(
              tenant("/units"),
              "POST",
              { kind: "DEPARTMENT", name: "Forbidden", code: "X" },
              cookie,
            )
          ).status,
        ).toBe(403);
      }
      expect(
        (await req("/institutions/" + b + "/units", "GET", undefined, admin))
          .status,
      ).toBe(403);
      const foreign = await db.academicUnit.create({
        data: {
          institutionId: b,
          kind: "DEPARTMENT",
          name: "Foreign",
          code: "F",
        },
      });
      expect(
        (
          await req(
            tenant("/units"),
            "POST",
            {
              kind: "PROGRAM",
              parentId: foreign.id,
              name: "Foreign",
              code: "F",
            },
            admin,
          )
        ).status,
      ).toBe(404);
      expect(
        (
          await req(
            tenant("/members/" + facultyId),
            "PATCH",
            { roleName: "FACULTY", active: false },
            admin,
          )
        ).status,
      ).toBe(200);
      expect(
        (await req(tenant("/units"), "GET", undefined, faculty)).status,
      ).toBe(403);
    });
    it("keeps one account across institutions and rolls back invalid roster imports", async () => {
      const aid = (
        await db.account.findUniqueOrThrow({
          where: { email: mail("student") },
        })
      ).id;
      await db.membership.create({
        data: { accountId: aid, institutionId: b, roleName: "FACULTY" },
      });
      expect(
        (await (await req("/me", "GET", undefined, student)).json())
          .memberships,
      ).toHaveLength(2);
      expect(
        await (
          await req("/institutions/" + b + "/units", "GET", undefined, student)
        ).json(),
      ).toEqual([]);
      const csv =
        "name,email,role,password\nImport," +
        mail("import") +
        ",STUDENT," +
        pass;
      expect(
        (
          await req(
            tenant("/members/import"),
            "POST",
            {
              csv: csv + "\nDuplicate," + mail("student") + ",FACULTY," + pass,
            },
            admin,
          )
        ).status,
      ).toBe(409);
      expect(
        await db.account.findUnique({ where: { email: mail("import") } }),
      ).toBeNull();
      expect((await create("/members/import", { csv })).imported).toBe(1);
    });
    it("admin and student can sign in, use their portal and sign out in a browser", async () => {
      const browser = await chromium.launch(
        process.platform === "win32" ? { channel: "msedge" } : {},
      );
      try {
        const page = await browser.newPage();
        for (const who of ["admin", "student"]) {
          await page.goto(origin);
          await page.getByLabel("Institutional email").fill(mail(who));
          await page.getByLabel("Password", { exact: true }).fill(pass);
          await page.getByRole("button", { name: "Sign in" }).click();
          if (who === "admin") {
            await page
              .getByRole("heading", { name: "Academic administration" })
              .waitFor();
            await page.getByLabel("Code", { exact: true }).first().fill("E2E");
            await page
              .getByLabel("Name", { exact: true })
              .first()
              .fill("Browser department");
            await page
              .getByRole("button", { name: "Add academic unit" })
              .click();
            await page.getByText("E2E · Browser department").waitFor();
          } else {
            await page.getByRole("heading", { name: "My subjects" }).waitFor();
            await page
              .getByRole("listitem")
              .filter({ hasText: "Private subject" })
              .waitFor();
          }
          await page.getByRole("button", { name: "Sign out" }).click();
          await page.getByRole("button", { name: "Sign in" }).waitFor();
        }
      } finally {
        await browser.close();
      }
    }, 60000);
  },
);
