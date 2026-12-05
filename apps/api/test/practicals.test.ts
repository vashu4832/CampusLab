import { gatewayAccess } from "../src/modules/workspaces/access.js";
import { io as connect } from "socket.io-client";
import { realtime } from "../src/modules/realtime.js";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import express from "express";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { spawn, type ChildProcess } from "node:child_process";
import { resolve } from "node:path";
import bcrypt from "bcrypt";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";
import { platform } from "../src/modules/platform.js";
import { objectStore } from "../src/modules/practicals/storage.js";
import { chromium } from "@playwright/test";
async function measurement(name: string, value: unknown) {
  await mkdir(".turbo", { recursive: true });
  await writeFile(
    resolve(".turbo", name + ".json"),
    JSON.stringify(value, null, 2),
  );
}
describe.skipIf(process.env.PHASE2_TEST !== "1")(
  "Published practicals and scanned evidence",
  () => {
    let manager: ChildProcess, evaluator: ChildProcess;
    let live: ReturnType<typeof realtime>;
    let db: PrismaClient,
      server: Server,
      worker: ChildProcess,
      origin: string,
      base: string,
      subject: string,
      teacher: string,
      admin: string,
      learner: string,
      outsider: string,
      peer: string,
      practical: string,
      assigned: string,
      uploaded: string,
      receipt: string;
    const unique = randomUUID(),
      password = randomUUID(),
      bucket = "campuslab-phase2-test",
      store = () => objectStore({ ...process.env, ARTIFACT_BUCKET: bucket });
    const body = {
      title: "Measure a circuit",
      instructions: "Upload the measurement record.",
      configuration: {
        mode: "FILE_UPLOAD",
        files: {
          formats: ["txt", "pdf"],
          maxFiles: 2,
          maxBytes: 10000,
          maxTotalBytes: 32 * 1024 * 1024,
        },
      },
      maxAttempts: 2,
    };
    async function call(
      path: string,
      method: string,
      token: string,
      data?: unknown,
    ) {
      return fetch(origin + "/api" + path, {
        method,
        headers: {
          Origin: origin,
          "Content-Type": "application/json",
          "X-CampusLab": "1",
          Cookie: token,
        },
        body: data ? JSON.stringify(data) : undefined,
      });
    }
    async function ok(
      path: string,
      method: string,
      token: string,
      data?: unknown,
    ) {
      const res = await call(base + path, method, token, data);
      expect(res.status, await res.clone().text()).toBe(200);
      return res.json();
    }
    async function upload(
      name: string,
      mime: string,
      data: string,
      token = learner,
    ) {
      const i = await ok(
        "/practicals/" + assigned + "/uploads",
        "POST",
        token,
        { filename: name, mime, bytes: Buffer.byteLength(data) },
      );
      const f = new FormData();
      for (const [k, v] of Object.entries(i.formData)) f.append(k, String(v));
      f.append("file", new Blob([data], { type: mime }), name);
      const response = await fetch(i.postURL, { method: "POST", body: f });
      expect(response.ok, await response.text()).toBe(true);
      await ok(
        "/practicals/" + assigned + "/uploads/" + i.id + "/finalize",
        "POST",
        token,
      );
      return i.id as string;
    }
    const waitState = async (id: string, state: string) =>
      expect
        .poll(
          async () =>
            (await db.artifact.findUniqueOrThrow({ where: { id } })).state,
          { timeout: 90000, interval: 1000 },
        )
        .toBe(state);
    beforeAll(async () => {
      const url = new URL(process.env.DATABASE_URL!);
      if (
        url.host !== "127.0.0.1:15432" ||
        url.pathname !== "/campuslab_phase1_test" ||
        new URL(process.env.REDIS_URL!).port !== "16379" ||
        process.env.MINIO_PORT !== "19000"
      )
        throw Error("Desktop test services required");
      db = new PrismaClient({
        adapter: new PrismaPg({ connectionString: url.href }),
      });
      const institution = await db.institution.create({
        data: { name: "Phase 2 acceptance", slug: "p-" + unique },
      });
      base = "/institutions/" + institution.id;
      subject = (
        await db.academicUnit.create({
          data: {
            institutionId: institution.id,
            kind: "SUBJECT",
            name: "Electronics",
            code: "EE",
          },
        })
      ).id;
      const env = {
        ...process.env,
        ARTIFACT_BUCKET: bucket,
        SCAN_QUEUE: "scan-" + unique,
      };
      const app = express();
      server = app.listen(0, "127.0.0.1");
      await once(server, "listening");
      origin = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
      app.use(
        "/api",
        platform(
          db,
          { ...env, FRONTEND_ORIGIN: origin },
          async () => true,
          (tenant, subject) => live.signal(tenant, subject),
        ),
      );
      app.use(
        "/internal/workspaces",
        gatewayAccess(db, { ...env, FRONTEND_ORIGIN: origin }),
      );
      if (process.env.WORKSPACE_TEST === "1")
        manager = spawn(process.execPath, ["--import", "tsx", "src/main.ts"], {
          cwd: resolve("apps/workspace-manager"),
          env: {
            ...env,
            API_PORT: String((server.address() as AddressInfo).port),
            WORKSPACE_QUEUE: "workspace-" + unique,
            WORKSPACE_POLL_MS: "500",
          },
          stdio: "inherit",
          windowsHide: true,
        });
      if (process.env.WORKSPACE_TEST === "1")
        evaluator = spawn(
          process.execPath,
          ["--import", "tsx", "src/main.ts"],
          {
            cwd: resolve("apps/evaluation-worker"),
            env,
            stdio: "inherit",
            windowsHide: true,
          },
        );
      app.use(express.static(resolve("apps/web/dist")));
      live = realtime(server, db, { ...env, FRONTEND_ORIGIN: origin });
      const hash = await bcrypt.hash(password, 12);
      async function user(label: string, roleName: string, grant: boolean) {
        const email = label.toLowerCase() + unique + "@example.test";
        const account = await db.account.create({
          data: { name: label, email, passwordHash: hash },
        });
        const m = await db.membership.create({
          data: {
            accountId: account.id,
            institutionId: institution.id,
            roleName,
          },
        });
        if (grant)
          await db.academicAccess.create({
            data: {
              institutionId: institution.id,
              subjectId: subject,
              memberId: m.id,
            },
          });
        const r = await call("/auth/login", "POST", "", { email, password });
        expect(r.status).toBe(204);
        return r.headers
          .getSetCookie()
          .map((s) => s.split(";")[0])
          .join("; ");
      }
      teacher = await user("Faculty", "FACULTY", true);
      learner = await user("Learner", "STUDENT", true);
      peer = await user("Peer", "STUDENT", true);
      admin = await user("Administrator", "ADMIN", false);
      outsider = await user("Unassigned", "FACULTY", false);
      if (process.env.SESSIONS_ONLY !== "1")
        worker = spawn(
          process.execPath,
          ["--import", "tsx", "src/scan-worker.ts"],
          {
            cwd: resolve("apps/api"),
            env,
            stdio: "inherit",
            windowsHide: true,
          },
        );
    }, 60000);
    afterAll(async () => {
      manager?.kill();
      evaluator?.kill();
      worker?.kill();
      if (live) await live.close();
      if (server?.listening) {
        server.closeAllConnections();
        await new Promise<void>((done) => server.close(() => done()));
      }
      if (db) await db.$disconnect();
    });
    it.skipIf(process.env.WORKSPACE_TEST !== "1")(
      "opens real Theia and submits an isolated workspace",
      async () => {
        const draft = await ok("/drafts", "POST", teacher, {
          ...body,
          subjectId: subject,
          configuration: { mode: "BROWSER_WORKSPACE", runtime: "PYTHON" },
        });
        const assignment = await ok(
          "/drafts/" + draft.id + "/publish",
          "POST",
          teacher,
          { revision: 1, dueAt: new Date(Date.now() + 3600000).toISOString() },
        );
        const session = await ok("/sessions", "POST", teacher, {
          assignmentId: assignment.id,
          startsAt: new Date(Date.now() - 1000).toISOString(),
          endsAt: new Date(Date.now() + 3000000).toISOString(),
        });
        const path = "/sessions/" + session.id;
        for (const [index, state] of ["READY", "LIVE"].entries())
          await ok(path + "/state", "POST", teacher, {
            state,
            revision: index + 1,
          });
        await ok(path + "/join", "POST", learner);
        const w = await ok(path + "/workspaces", "POST", learner);
        const action = "/workspaces/" + w.id + "/";
        const state = async (id: string) =>
          db.workspace.findUniqueOrThrow({ where: { id } });
        const wait = async (id: string, expected: string) =>
          expect
            .poll(async () => (await state(id)).state, {
              timeout: 165000,
              interval: 800,
            })
            .toBe(expected);
        const { execFile } = await import("node:child_process"),
          { promisify } = await import("node:util"),
          docker = promisify(execFile);
        let second: string | undefined;
        try {
          await wait(w.id, "RUNNING");
          expect(await ok(path + "/workspaces", "GET", peer)).toEqual([]);
          expect((await ok(path + "/workspaces", "GET", teacher))[0].id).toBe(
            w.id,
          );
          expect(
            (await call(base + action + "launch", "POST", peer)).status,
          ).toBe(404);
          const launch = await ok(action + "launch", "POST", learner);
          const browser = await chromium.launch({
            channel: process.platform === "win32" ? "msedge" : undefined,
            args: ["--host-resolver-rules=MAP *.localhost 127.0.0.1"],
          });
          try {
            const portal = await browser.newPage();
            const gate = new URL(launch.url).origin;
            expect((await portal.goto(gate))?.status()).toBe(403);
            await portal.context().addCookies(
              learner.split("; ").map((pair) => {
                const eq = pair.indexOf("=");
                return {
                  name: pair.slice(0, eq),
                  value: pair.slice(eq + 1),
                  url: origin,
                  httpOnly: true,
                };
              }),
            );
            await portal.goto(origin);
            await portal
              .getByLabel("Assigned practical")
              .selectOption(assignment.id);
            await portal
              .getByRole("button", { name: "Get IDE access" })
              .click();
            const opened = portal.context().waitForEvent("page");
            await portal
              .getByRole("button", { name: "Open Theia IDE" })
              .click();
            const page = await opened;
            await page.waitForURL(gate + "/**", {
              waitUntil: "commit",
              timeout: 60000,
            });
            await page
              .locator("#theia-shell, .theia-ApplicationShell")
              .first()
              .waitFor({ timeout: 90000 });
            await page
              .getByRole("button", { name: /yes.*trust/i })
              .click({ timeout: 2500 })
              .catch(() => {});
            await page
              .getByText("Open", { exact: true })
              .first()
              .click({ timeout: 60000 });
            const dialog = page
              .locator(".dialogBlock, [role=dialog]")
              .filter({ hasText: /open/i })
              .last();
            await dialog.waitFor({ timeout: 20000 });
            const filename = dialog.getByText("main.py", { exact: true });
            if (!(await filename.isVisible())) {
              await dialog.locator(".theia-LocationInputToggle").click();
              const input = dialog.locator("input.theia-select");
              await input.fill("/home/project/");
              await input.press("Enter");
            }
            await filename
              .first()
              .dblclick({ timeout: 20000 })
              .catch(async (e) => {
                console.warn("File chooser", await dialog.innerText());
                throw e;
              });
            await page
              .getByText('print("CampusLab")', { exact: true })
              .last()
              .click({ timeout: 30000, force: true });
            await page.keyboard.press("Control+Home");
            await page.keyboard.insertText("# saved in CampusLab\n");
            await page.keyboard.press("Control+s");
            await expect
              .poll(
                async () =>
                  (
                    await docker("docker", [
                      "exec",
                      "campuslab-desktop-ide-" + w.id,
                      "cat",
                      "/home/project/main.py",
                    ])
                  ).stdout,
                { timeout: 20000 },
              )
              .toContain("# saved in CampusLab");
            const result = await docker("docker", [
              "exec",
              "campuslab-desktop-ide-" + w.id,
              "python3",
              "/home/project/main.py",
            ]);
            expect(result.stdout.trim()).toBe("CampusLab");
          } finally {
            await browser.close();
          }
          await ok(action + "suspend", "POST", learner);
          await wait(w.id, "SUSPENDED");
          await ok(action + "resume", "POST", learner);
          await wait(w.id, "RUNNING");
          await ok(action + "submit", "POST", learner, {
            requestId: randomUUID(),
            artifactIds: [],
          });
          await wait(w.id, "SUBMITTED");
          const snap = await db.workspaceSnapshot.findUniqueOrThrow({
            where: { workspaceId: w.id },
          });
          const download =
            "/practicals/" +
            assignment.id +
            "/attempts/" +
            snap.attemptId +
            "/workspace";
          expect((await call(base + download, "POST", peer)).status).toBe(404);

          const practicalUrl = "/practicals/" + assignment.id;
          const plan = await ok(practicalUrl + "/test-plans", "POST", teacher, {
            cases: [
              {
                name: "Program output",
                input: "",
                expected: "CampusLab",
                marks: 5,
              },
              {
                name: "Different output",
                input: "",
                expected: "Different",
                marks: 3,
              },
            ],
          });
          const runsUrl =
            practicalUrl + "/attempts/" + snap.attemptId + "/runs";
          await ok(runsUrl, "POST", teacher, { planId: plan.id });
          await expect
            .poll(async () => (await ok(runsUrl, "GET", teacher))[0].state, {
              timeout: 100000,
            })
            .toBe("COMPLETE");
          expect(
            (await ok(runsUrl, "GET", teacher))[0].results.map(
              (r: { awarded: number }) => r.awarded,
            ),
          ).toEqual([5, 0]);
          const link = await ok(download, "POST", teacher);
          const archive = await (await fetch(link.url)).json();
          expect(
            Buffer.from(
              archive.files.find((f: { path: string }) => f.path === "main.py")
                .data,
              "base64",
            ).toString(),
          ).toContain("# saved in CampusLab");
          const reviewBrowser = await chromium.launch(
            process.platform === "win32" ? { channel: "msedge" } : {},
          );
          try {
            const facultyPage = await reviewBrowser.newPage();
            await facultyPage.context().addCookies(
              teacher.split("; ").map((pair) => {
                const i = pair.indexOf("=");
                return {
                  name: pair.slice(0, i),
                  value: pair.slice(i + 1),
                  url: origin,
                  httpOnly: true,
                };
              }),
            );
            await facultyPage.goto(
              origin +
                "/?practical=" +
                assignment.id +
                "&attempt=" +
                snap.attemptId +
                "#practicals",
            );
            const preview = facultyPage.getByText("Review submitted source", {
              exact: true,
            });
            await preview.focus();
            await preview.press("Enter");
            await facultyPage
              .getByLabel("Project file")
              .selectOption("main.py");
            await facultyPage
              .locator("pre")
              .filter({ hasText: "# saved in CampusLab" })
              .waitFor();
          } finally {
            await reviewBrowser.close();
          }
          await expect
            .poll(async () => !!(await state(w.id)).cleanedAt, {
              timeout: 30000,
            })
            .toBe(true);
          second = (await ok(path + "/workspaces", "POST", learner))
            .id as string;
          await wait(second, "RUNNING");
          await db.workspace.update({
            where: { id: second },
            data: { expiresAt: new Date(Date.now() - 1000) },
          });
          await wait(second, "EXPIRED");
          await expect
            .poll(async () => !!(await state(second!)).cleanedAt, {
              timeout: 30000,
            })
            .toBe(true);
          for (const id of [w.id, second]) {
            const filter = "label=campuslab.desktop.workspace=" + id;
            expect(
              (
                await docker("docker", ["ps", "-aq", "--filter", filter])
              ).stdout.trim(),
            ).toBe("");
            expect(
              (
                await docker("docker", [
                  "volume",
                  "ls",
                  "-q",
                  "--filter",
                  filter,
                ])
              ).stdout.trim(),
            ).toBe("");
          }
        } finally {
          for (const id of [w.id, second].filter(Boolean) as string[]) {
            if (!(await state(id)).cleanedAt) {
              await db.workspace.update({
                where: { id },
                data: { expiresAt: new Date(Date.now() - 1000) },
              });
              await expect
                .poll(async () => !!(await state(id)).cleanedAt, {
                  timeout: 30000,
                })
                .toBe(true);
            }
          }
        }
      },
      400000,
    );
    it.skipIf(process.env.CLASSROOM_IDE_TEST !== "1")(
      "measures concurrent workspace and grading requests",
      async () => {
        const draft = await ok("/drafts", "POST", teacher, {
          ...body,
          subjectId: subject,
          configuration: { mode: "BROWSER_WORKSPACE", runtime: "PYTHON" },
        });
        const due = new Date(Date.now() + 3600000).toISOString();
        const assignment = await ok(
          "/drafts/" + draft.id + "/publish",
          "POST",
          teacher,
          { revision: 1, dueAt: due },
        );
        const path = "/practicals/" + assignment.id;
        const plan = await ok(path + "/test-plans", "POST", teacher, {
          cases: [
            { name: "Starter", input: "", expected: "CampusLab", marks: 1 },
          ],
        });
        const session = await ok("/sessions", "POST", teacher, {
          assignmentId: assignment.id,
          startsAt: new Date(Date.now() - 1000).toISOString(),
          endsAt: due,
        });
        const lab = "/sessions/" + session.id;
        for (const [i, state] of ["READY", "LIVE"].entries())
          await ok(lab + "/state", "POST", teacher, { state, revision: i + 1 });
        const tokens = [learner, peer];
        for (const token of tokens) await ok(lab + "/join", "POST", token);
        const started = Date.now(),
          ids: string[] = [],
          provisionMs: number[] = [],
          queueMs: number[] = [];
        let conflicts = 0;
        async function concurrent(
          action: (token: string, i: number) => Promise<void>,
        ) {
          const results = await Promise.allSettled(tokens.map(action));
          for (const result of results)
            if (result.status === "rejected") throw result.reason;
        }
        try {
          await concurrent(async (token, i) => {
            let response = await call(
              base + lab + "/workspaces",
              "POST",
              token,
            );
            if (response.status === 409) {
              conflicts++;
              response = await call(base + lab + "/workspaces", "POST", token);
            }
            expect(response.status, await response.clone().text()).toBe(200);
            ids[i] = (await response.json()).id;
            await expect
              .poll(
                async () =>
                  (
                    await db.workspace.findUniqueOrThrow({
                      where: { id: ids[i] },
                    })
                  ).state,
                { timeout: 180000, interval: 500 },
              )
              .toBe("RUNNING");
            provisionMs[i] = Date.now() - started;
          });
          const runs: string[] = [];
          for (const [i, id] of ids.entries()) {
            await ok("/workspaces/" + id + "/submit", "POST", tokens[i], {
              requestId: randomUUID(),
              artifactIds: [],
            });
            await expect
              .poll(
                async () =>
                  !!(await db.workspaceSnapshot.findUnique({
                    where: { workspaceId: id },
                  })),
                { timeout: 60000 },
              )
              .toBe(true);
            const snapshot = await db.workspaceSnapshot.findUniqueOrThrow({
              where: { workspaceId: id },
            });
            runs.push(path + "/attempts/" + snapshot.attemptId + "/runs");
          }
          await concurrent(async (_, i) => {
            let response = await call(base + runs[i], "POST", teacher, {
              planId: plan.id,
            });
            if (response.status === 409) {
              conflicts++;
              response = await call(base + runs[i], "POST", teacher, {
                planId: plan.id,
              });
            }
            expect(response.status, await response.clone().text()).toBe(200);
            await expect
              .poll(async () => (await ok(runs[i], "GET", teacher))[0].state, {
                timeout: 120000,
              })
              .toBe("COMPLETE");
            const run = (await ok(runs[i], "GET", teacher))[0];
            expect(run.results[0].awarded).toBe(1);
            const record = await db.evaluationRun.findUniqueOrThrow({
              where: { id: run.id },
            });
            queueMs[i] =
              record.startedAt!.getTime() - record.createdAt.getTime();
          });
          await measurement("classroom-ide", {
            provisionMs,
            queueMs,
            conflicts,
            completed: runs.length,
            elapsedMs: Date.now() - started,
          });
        } finally {
          for (const id of ids.filter(Boolean)) {
            await db.workspace.updateMany({
              where: { id, cleanedAt: null },
              data: { expiresAt: new Date(0) },
            });
            await expect
              .poll(
                async () =>
                  (await db.workspace.findUniqueOrThrow({ where: { id } }))
                    .cleanedAt,
                { timeout: 60000 },
              )
              .toBeTruthy();
          }
        }
      },
      420000,
    );
    it.skipIf(process.env.WORKSPACE_TEST !== "1")(
      "verifies hybrid submission, session pause and manual termination",
      async () => {
        const draft = await ok("/drafts", "POST", teacher, {
          ...body,
          subjectId: subject,
          configuration: {
            ...body.configuration,
            mode: "HYBRID",
            runtime: "SQL",
          },
        });
        const assignment = await ok(
          "/drafts/" + draft.id + "/publish",
          "POST",
          teacher,
          { revision: 1, dueAt: new Date(Date.now() + 3600000).toISOString() },
        );
        assigned = assignment.id;
        const session = await ok("/sessions", "POST", teacher, {
          assignmentId: assigned,
          startsAt: new Date(Date.now() - 1000).toISOString(),
          endsAt: new Date(Date.now() + 3600000).toISOString(),
        });
        const path = "/sessions/" + session.id,
          ids: string[] = [];
        const transition = (state: string, revision: number) =>
          ok(path + "/state", "POST", teacher, { state, revision });
        const row = (id: string) =>
          db.workspace.findUniqueOrThrow({ where: { id } });
        const wait = (id: string, state: string) =>
          expect
            .poll(async () => (await row(id)).state, {
              timeout: 165000,
              interval: 700,
            })
            .toBe(state);
        const clean = (id: string) =>
          expect
            .poll(async () => !!(await row(id)).cleanedAt, { timeout: 30000 })
            .toBe(true);
        await transition("READY", 1);
        await transition("LIVE", 2);
        try {
          const first = await ok(path + "/workspaces", "POST", learner);
          ids.push(first.id);
          const actions = "/workspaces/" + first.id + "/";
          await wait(first.id, "RUNNING");
          expect(
            (await call(base + path + "/workspaces", "GET", outsider)).status,
          ).toBe(404);
          await transition("PAUSED", 3);
          await wait(first.id, "SUSPENDED");
          expect(
            (await call(base + actions + "resume", "POST", learner)).status,
          ).toBe(409);
          await transition("LIVE", 4);
          await ok(actions + "resume", "POST", learner);
          await wait(first.id, "RUNNING");
          expect(
            (
              await call(base + actions + "submit", "POST", learner, {
                requestId: randomUUID(),
                artifactIds: [],
              })
            ).status,
          ).toBe(422);
          const file = await upload("worksheet.txt", "text/plain", "SELECT 1");
          await waitState(file, "CLEAN");
          const submit = { requestId: randomUUID(), artifactIds: [file] };
          await ok(actions + "submit", "POST", learner, submit);
          await wait(first.id, "SUBMITTED");
          await ok(actions + "submit", "POST", learner, submit);
          const receipt = await db.attempt.findFirstOrThrow({
            where: { requestId: submit.requestId },
            include: { files: true, workspaceSnapshot: true },
          });
          expect(receipt.files[0].artifactId).toBe(file);
          expect(receipt.workspaceSnapshot?.workspaceId).toBe(first.id);
          await clean(first.id);
          const next = await ok(path + "/workspaces", "POST", learner);
          ids.push(next.id);
          await wait(next.id, "RUNNING");
          await ok("/workspaces/" + next.id + "/terminate", "POST", learner);
          await wait(next.id, "TERMINATED");
          await clean(next.id);
          // Simulate a runtime loss using only this test's labeled, immutable container ID.
          const interrupted = await ok(path + "/workspaces", "POST", learner);
          ids.push(interrupted.id);
          await wait(interrupted.id, "RUNNING");
          const { execFile } = await import("node:child_process"),
            { promisify } = await import("node:util");
          const exec = promisify(execFile);
          const info = JSON.parse(
            (
              await exec("docker", [
                "inspect",
                "campuslab-desktop-ide-" + interrupted.id,
              ])
            ).stdout,
          )[0];
          expect(info.Config.Labels["campuslab.desktop.workspace"]).toBe(
            interrupted.id,
          );
          await exec("docker", ["stop", "-t", "1", info.Id]);
          await wait(interrupted.id, "FAILED");
          await clean(interrupted.id);
          const visible = (await ok(path + "/workspaces", "GET", learner)).find(
            (v: { id: string }) => v.id === interrupted.id,
          );
          expect(visible.error).toContain("stopped");
          const recovered = await ok(path + "/workspaces", "POST", learner);
          ids.push(recovered.id);
          await wait(recovered.id, "RUNNING");
          await ok(
            "/workspaces/" + recovered.id + "/terminate",
            "POST",
            learner,
          );
          await clean(recovered.id);
        } finally {
          for (const id of ids) {
            if (!(await row(id)).cleanedAt) {
              await db.workspace.update({
                where: { id },
                data: { expiresAt: new Date(0) },
              });
              await clean(id);
            }
          }
        }
      },
      400000,
    );
    it("publishes immutable subject versions and enforces teaching scope", async () => {
      expect(
        (
          await call(base + "/drafts", "POST", outsider, {
            ...body,
            subjectId: subject,
          })
        ).status,
      ).toBe(404);
      practical = (
        await ok("/drafts", "POST", teacher, { ...body, subjectId: subject })
      ).id;
      const publication = {
        revision: 1,
        dueAt: new Date(Date.now() + 86400000).toISOString(),
      };
      const a = await ok(
        "/drafts/" + practical + "/publish",
        "POST",
        teacher,
        publication,
      );
      assigned = a.id;
      expect((await call(base + "/drafts", "GET", learner)).status).toBe(403);
      for (const [i, configuration] of [
        { mode: "BROWSER_WORKSPACE", runtime: "PYTHON" },
        { ...body.configuration, mode: "HYBRID", runtime: "SQL" },
      ].entries()) {
        await ok("/drafts/" + practical, "PATCH", teacher, {
          ...body,
          title: "Later revision",
          revision: i + 1,
          configuration,
        });
        await ok("/drafts/" + practical + "/publish", "POST", teacher, {
          ...publication,
          revision: i + 2,
        });
      }
      expect(
        (await ok("/practicals", "GET", learner)).find(
          (x: { id: string }) => x.id === assigned,
        ).version.title,
      ).toBe(body.title);
      await expect(
        db.practicalVersion.update({
          where: { id: a.versionId },
          data: { title: "Overwrite" },
        }),
      ).rejects.toThrow();
    });
    it("accepts opaque attachments, rejects oversized intents and quarantines the antivirus test file", async () => {
      const path = "/practicals/" + assigned + "/uploads";
      expect(
        (
          await call(base + path, "POST", learner, {
            filename: "bad.zip",
            mime: "application/zip",
            bytes: 10 * 1024 * 1024 + 1,
          })
        ).status,
      ).toBe(422);
      expect(
        (
          await call(base + path, "POST", learner, {
            filename: "../report.pdf",
            bytes: 4,
            mime: "text/plain",
          })
        ).status,
      ).toBe(422);
      const mismatch = await ok(path, "POST", learner, {
        filename: "Makefile",
        bytes: 4,
        mime: "application/javascript",
      });
      expect(mismatch.formData["Content-Type"]).toBe(
        "application/octet-stream",
      );
      const storage = store();
      await storage.client.putObject(
        bucket,
        "incoming/" + mismatch.id,
        Buffer.from("123"),
        3,
      );
      expect(
        (await ok(path + "/" + mismatch.id + "/finalize", "POST", learner))
          .state,
      ).toBe("REJECTED");
      await ok(path + "/" + mismatch.id, "DELETE", learner);
      const bad = await upload(
        "research.xyz",
        "application/pdf",
        "x".repeat(10 * 1024 * 1024),
      );
      await waitState(bad, "CLEAN");
      const testFile =
        "X5O!P%@AP[4" +
        String.fromCharCode(92) +
        "PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";
      const infected = await upload("check.txt", "text/plain", testFile);
      await waitState(infected, "QUARANTINED");
      expect(
        (
          await call(
            base + "/practicals/" + assigned + "/attempts",
            "POST",
            learner,
            { requestId: randomUUID(), artifactIds: [infected] },
          )
        ).status,
      ).toBe(422);
      await ok(path + "/" + bad, "DELETE", learner);
      await ok(path + "/" + infected, "DELETE", learner);
    }, 200000);
    it("records immutable attempts, supports retries, and restricts evidence downloads", async () => {
      uploaded = await upload(
        "measurements.txt",
        "text/plain",
        "voltage = 3.3 V",
      );
      await waitState(uploaded, "CLEAN");
      const path = "/practicals/" + assigned,
        request = { requestId: randomUUID(), artifactIds: [uploaded] };
      expect(
        (await call(base + path + "/attempts", "POST", peer, request)).status,
      ).toBe(422);
      const first = await ok(path + "/attempts", "POST", learner, request);
      receipt = first.id;
      expect((await ok(path + "/attempts", "POST", learner, request)).id).toBe(
        receipt,
      );
      expect(await ok(path + "/attempts", "GET", peer)).toEqual([]);
      expect(
        (
          await call(
            base + path + "/evidence/" + uploaded + "/download",
            "POST",
            peer,
          )
        ).status,
      ).toBe(404);
      expect(
        (await call(base + path + "/attempts", "GET", outsider)).status,
      ).toBe(404);
      expect(
        (await call(base + path + "/uploads/" + uploaded, "DELETE", learner))
          .status,
      ).toBe(404);
      const d = await ok(
        path + "/evidence/" + uploaded + "/download",
        "POST",
        teacher,
      );
      const evidence = await fetch(d.url);
      expect(evidence.headers.get("content-disposition")).toContain(
        "attachment",
      );
      expect(evidence.headers.get("content-type")).toContain(
        "application/octet-stream",
      );
      expect(await evidence.text()).toBe("voltage = 3.3 V");
      const next = await upload(
        "revision.txt",
        "text/plain",
        "voltage = 3.4 V",
      );
      await waitState(next, "CLEAN");
      expect(
        (
          await ok(path + "/attempts", "POST", learner, {
            requestId: randomUUID(),
            artifactIds: [next],
          })
        ).number,
      ).toBe(2);
      expect(await ok(path + "/attempts", "GET", teacher)).toHaveLength(2);
      expect(
        (
          await call(base + path + "/uploads", "POST", learner, {
            filename: "extra.txt",
            mime: "text/plain",
            bytes: 2,
          })
        ).status,
      ).toBe(409);
      expect(
        (
          await store().client.statObject(
            bucket,
            "evidence/" + uploaded + "/" + first.files[0].artifact.checksum,
          )
        ).size,
      ).toBe(15);
    }, 200000);
    it("keeps drafts private and publishes criterion marks only to the submitting student", async () => {
      const path =
        "/practicals/" + assigned + "/attempts/" + receipt + "/grades";
      const definition = {
        name: "Reasoning",
        criteria: [
          {
            name: "Logic",
            instructions: "Explain the solution",
            maximum: 20,
            weight: 75,
          },
          {
            name: "Presentation",
            instructions: "Show results",
            maximum: 10,
            weight: 25,
          },
        ],
      };
      const rubric = await ok(
        "/subjects/" + subject + "/rubrics",
        "POST",
        teacher,
        definition,
      );
      await ok("/rubrics/" + rubric.id, "PATCH", teacher, {
        ...definition,
        publish: true,
        revision: 1,
      });
      const grade = {
        rubricId: rubric.id,
        scores: [10, 10],
        state: "FINAL",
        revision: 0,
        feedback: "Explain your choice.",
        privateNotes: "Internal review only",
      };
      expect((await call(base + path, "POST", learner, grade)).status).toBe(
        403,
      );
      expect((await call(base + path, "POST", outsider, grade)).status).toBe(
        404,
      );
      expect(
        (
          await call(base + path, "POST", teacher, {
            ...grade,
            scores: [21, 0],
          })
        ).status,
      ).toBe(422);
      await ok(path, "POST", teacher, grade);
      expect(await ok(path, "GET", learner)).toEqual([]);
      expect((await call(base + path, "POST", teacher, grade)).status).toBe(
        409,
      );
      await ok(path, "POST", teacher, {
        ...grade,
        state: "PUBLISHED",
        revision: 1,
      });
      const [visible] = await ok(path, "GET", learner);
      expect(Number(visible.points)).toBe(18.75);
      expect(visible.feedback).toBe(grade.feedback);
      expect(visible).not.toHaveProperty("privateNotes");
      expect((await call(base + path, "GET", peer)).status).toBe(404);
    });
    it("derives scoped progress, filters the queue and delivers private grade notifications", async () => {
      const scoped = await ok(
        "/overview?days=7&subject=" + subject,
        "GET",
        learner,
      );
      expect(scoped.totals.published).toBe(1);
      expect(scoped.totals.submissions).toBe(2);
      expect(scoped.totals.performance).toBe(62.5);
      expect((await ok("/overview", "GET", peer)).totals.submissions).toBe(0);
      expect(
        (await ok("/overview?subject=" + subject, "GET", outsider)).totals
          .subjects,
      ).toBe(0);
      expect(
        (await ok("/review-queue?state=PUBLISHED", "GET", teacher))[0].id,
      ).toBe(receipt);
      expect((await call(base + "/review-queue", "GET", peer)).status).toBe(
        403,
      );
      const adminView = await ok("/overview", "GET", admin);
      expect(
        adminView.people.find(
          (r: { roleName: string }) => r.roleName === "STUDENT",
        )._count,
      ).toBe(2);
      expect(
        (
          await call(base + "/announcements", "POST", learner, {
            message: "Unauthorized",
          })
        ).status,
      ).toBe(403);
      await ok("/announcements", "POST", admin, {
        message: "Lab timetable updated",
      });
      const foreignTenant = await db.institution.create({
        data: { name: "Separate institution", slug: "other-" + unique },
      });
      const foreignBase = "/institutions/" + foreignTenant.id;
      expect(
        (await call(foreignBase + "/overview", "GET", teacher)).status,
      ).toBe(403);
      const member = await db.membership.findFirstOrThrow({
        where: {
          institutionId: base.split("/").at(-1),
          roleName: "FACULTY",
          assignments: { some: { subjectId: subject } },
        },
      });
      await db.membership.create({
        data: {
          institutionId: foreignTenant.id,
          accountId: member.accountId,
          roleName: "FACULTY",
        },
      });
      expect(
        (
          await call(
            foreignBase +
              "/practicals/" +
              assigned +
              "/attempts/" +
              receipt +
              "/grades",
            "GET",
            teacher,
          )
        ).status,
      ).toBe(404);
      const isolated = await call(
        foreignBase + "/notifications",
        "GET",
        teacher,
      );
      expect((await isolated.json()).rows).toEqual([]);
      const inbox = await ok("/notifications", "GET", learner),
        notice = inbox.rows.find(
          (n: { kind: string }) => n.kind === "evaluation.published",
        );
      expect(notice.attemptId).toBe(receipt);
      expect(
        (
          await call(base + "/notifications/" + notice.id, "PATCH", peer, {
            read: true,
          })
        ).status,
      ).toBe(404);
      await ok("/notifications/" + notice.id, "PATCH", learner, { read: true });
      expect((await ok("/notifications", "GET", learner)).unread).toBe(
        inbox.unread - 1,
      );
      expect((await ok("/notifications?page=2", "GET", learner)).rows).toEqual(
        [],
      );
    });
    it("enforces session transitions, attendance scope, notification delivery and polling recovery", async () => {
      const institutionId = base.split("/").pop();
      const socket = (cookie: string, tenant = institutionId) =>
        connect(origin, {
          path: "/api/live",
          auth: { institutionId: tenant },
          transports: ["websocket"],
          extraHeaders: { Origin: origin, Cookie: cookie },
          reconnection: false,
          autoConnect: false,
        });
      const invalid = socket(""),
        foreign = socket(learner, randomUUID()),
        valid = socket(learner);
      try {
        for (const denied of [invalid, foreign]) {
          const refusal = once(denied, "connect_error");
          denied.connect();
          await refusal;
          expect(denied.connected).toBe(false);
        }
        const connected = once(valid, "connect");
        valid.connect();
        await connected;
        const notified = once(valid, "sessions.changed");
        const window = {
          assignmentId: assigned,
          startsAt: new Date(Date.now() - 30000).toISOString(),
          endsAt: new Date(Date.now() + 3600000).toISOString(),
        };
        expect(
          (await call(base + "/sessions", "POST", outsider, window)).status,
        ).toBe(404);
        const session = await ok("/sessions", "POST", teacher, window),
          path = "/sessions/" + session.id;
        await notified;
        expect(
          (await ok("/session-notices", "GET", learner)).some(
            (n: { sessionId: string }) => n.sessionId === session.id,
          ),
        ).toBe(true);
        expect(
          (await call(base + path + "/join", "POST", learner)).status,
        ).toBe(409);
        expect(
          (
            await call(base + path + "/state", "POST", teacher, {
              state: "LIVE",
              revision: 1,
            })
          ).status,
        ).toBe(409);
        for (const [i, state] of ["READY", "LIVE"].entries())
          await ok(path + "/state", "POST", teacher, {
            state,
            revision: i + 1,
          });
        const joined = await ok(path + "/join", "POST", learner);
        expect((await ok(path + "/join", "POST", learner)).id).toBe(joined.id);
        expect(
          (await call(base + path + "/roster", "GET", learner)).status,
        ).toBe(403);
        expect(await ok("/sessions", "GET", outsider)).toEqual([]);
        await ok(path + "/attendance", "POST", teacher, {
          memberId: joined.memberId,
          status: "LATE",
          reason: "Arrival verified by instructor",
        });
        const roster = await ok(path + "/roster", "GET", teacher);
        expect(
          roster
            .find((m: { id: string }) => m.id === joined.memberId)
            .attendance[0].history.map((h: { status: string }) => h.status),
        ).toEqual(["PRESENT", "LATE"]);
        valid.disconnect();
        await ok(path + "/state", "POST", teacher, {
          state: "PAUSED",
          revision: 3,
        });
        expect((await call(base + path + "/join", "POST", peer)).status).toBe(
          409,
        );
        await ok(path + "/state", "POST", teacher, {
          state: "COMPLETED",
          revision: 4,
        });
        const mine = (await ok("/sessions", "GET", learner)).find(
          (s: { id: string }) => s.id === session.id,
        );
        expect(mine.state).toBe("COMPLETED");
        expect(mine.attendance).toEqual([{ status: "LATE" }]);
        expect((await ok("/sessions", "GET", peer))[0].attendance).toEqual([]);
      } finally {
        for (const s of [valid, invalid, foreign]) s.disconnect();
      }
    }, 90000);
    it("lets a second student upload directly from the portal and view their receipt", async () => {
      const browser = await chromium.launch(
        process.platform === "win32" ? { channel: "msedge" } : {},
      );
      try {
        const page = await browser.newPage();
        page.setDefaultTimeout(45000);
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto(origin, { waitUntil: "domcontentloaded" });
        await page
          .getByLabel("Institutional email")
          .fill("Peer" + unique + "@example.test");
        await page.getByLabel("Password", { exact: true }).fill(password);
        await page.getByRole("button", { name: "Sign in" }).click();
        await page.getByLabel("Assigned practical").selectOption(assigned);
        console.info("Browser selected published assignment");
        await page.getByLabel("Upload evidence").setInputFiles({
          name: "reading.dataset",
          mimeType: "text/plain",
          buffer: Buffer.from("Measured reading"),
        });

        await page
          .getByRole("button", { name: "Submit clean files" })
          .click({ timeout: 90000 });
        const confirmation = page.getByRole("dialog");
        await confirmation.waitFor();
        expect(
          await confirmation
            .getByRole("button", { name: "Cancel" })
            .evaluate((el) => el === document.activeElement),
        ).toBe(true);
        await page.keyboard.press("Escape");
        expect(
          await page
            .getByRole("button", { name: "Submit clean files" })
            .evaluate((el) => el === document.activeElement),
        ).toBe(true);
        await page.keyboard.press("Enter");
        await page
          .getByRole("dialog")
          .getByRole("button", { name: "Confirm", exact: true })
          .click();
        await page.locator("summary").filter({ hasText: "Attempt 1" }).click();
        await page.getByText(/Receipt [a-f0-9-]+/).waitFor();
        console.info("Browser displayed submission receipt");
        await page.getByLabel("Scheduled session").selectOption({ index: 1 });
        await page.getByText(/Session status: COMPLETED/).waitFor();
        console.info("Browser displayed completed session");
        const [submitted] = await ok(
          "/practicals/" + assigned + "/attempts",
          "GET",
          peer,
        );
        const reviewer = await browser.newPage();
        await reviewer.context().addCookies(
          teacher.split("; ").map((pair) => {
            const i = pair.indexOf("=");
            return {
              name: pair.slice(0, i),
              value: pair.slice(i + 1),
              url: origin,
              httpOnly: true,
            };
          }),
        );
        await reviewer.goto(
          origin +
            "/?practical=" +
            assigned +
            "&attempt=" +
            submitted.id +
            "#practicals",
        );
        await reviewer.getByLabel("Activity period").selectOption({ index: 0 });
        const inbox = reviewer
          .locator("details")
          .filter({
            has: reviewer
              .locator("summary")
              .filter({ hasText: "Notifications" }),
          })
          .first();
        await inbox.locator("summary").first().click();
        const notice = inbox
          .locator("article")
          .filter({
            has: reviewer.getByRole("button", {
              name: "Mark read",
              exact: true,
            }),
          })
          .first();
        const noticeText = await notice.locator("p").innerText();
        await notice.getByRole("button").click();
        await inbox
          .locator("article")
          .filter({ hasText: noticeText })
          .getByRole("button", { name: "Mark unread" })
          .first()
          .waitFor();
        await inbox.locator("summary").first().click();
        const review = reviewer
          .locator("details")
          .filter({
            has: reviewer.getByText("Receipt " + submitted.id, { exact: true }),
          })
          .first();
        await review.getByText("Marks and feedback", { exact: true }).click();
        await review.getByLabel(/Logic \/ 20/).fill("18");
        await review.getByLabel(/Presentation \/ 10/).fill("9");
        await review
          .getByLabel("Feedback to student")
          .fill("Strong analysis from the dataset.");
        await review.getByRole("button", { name: "Finalize marks" }).click();
        await review.getByRole("button", { name: "Publish marks" }).click();
        await expect
          .poll(
            async () =>
              (
                await ok(
                  "/practicals/" +
                    assigned +
                    "/attempts/" +
                    submitted.id +
                    "/grades",
                  "GET",
                  peer,
                )
              ).length,
          )
          .toBe(1);
        await page.setViewportSize({ width: 390, height: 844 });
        await page.reload();
        await page
          .getByText("Strong analysis from the dataset.", { exact: true })
          .first()
          .waitFor();
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth + 1,
          ),
        ).toBe(true);
        await reviewer.getByText("Evaluation rubrics", { exact: true }).click();
        const editor = reviewer
          .locator("details")
          .filter({
            has: reviewer.getByText("Evaluation rubrics", { exact: true }),
          })
          .last();
        await editor
          .getByLabel("Rubric name", { exact: true })
          .fill("Browser review");
        await editor
          .getByLabel("Criterion name", { exact: true })
          .fill("Reasoning");
        await editor.getByRole("button", { name: "Save draft rubric" }).click();
        await editor
          .getByLabel("Rubric", { exact: true })
          .selectOption({ label: "Browser review · Draft" });
        await editor
          .getByLabel("Criterion name", { exact: true })
          .fill("Analysis");
        await editor.getByRole("button", { name: "Publish rubric" }).click();
        await editor
          .getByLabel("Rubric", { exact: true })
          .selectOption({ label: "Browser review · Published" });
        expect(
          await editor
            .getByLabel("Criterion name", { exact: true })
            .inputValue(),
        ).toBe("Analysis");
        await reviewer.close();
        await page.close();
      } finally {
        await browser.close();
      }
    }, 240000);
    it.skipIf(process.env.CLASSROOM_PROBE !== "1")(
      "measures a two-student classroom workload",
      async () => {
        const assignmentDraft = await ok("/drafts", "POST", teacher, {
          ...body,
          subjectId: subject,
        });
        assigned = (
          await ok(
            "/drafts/" + assignmentDraft.id + "/publish",
            "POST",
            teacher,
            {
              revision: 1,
              dueAt: new Date(Date.now() + 3600000).toISOString(),
            },
          )
        ).id;
        const measurements: Record<string, number[]> = {};
        async function time<T>(name: string, task: () => Promise<T>) {
          const start = performance.now();
          try {
            return await task();
          } finally {
            (measurements[name] ??= []).push(
              Math.round(performance.now() - start),
            );
          }
        }
        await Promise.all(
          ["learner", "peer"].map((label) =>
            time("loginMs", async () => {
              expect(
                (
                  await call("/auth/login", "POST", "", {
                    email: label + unique + "@example.test",
                    password,
                  })
                ).status,
              ).toBe(204);
            }),
          ),
        );
        const data = "x".repeat(256 * 1024);
        const work = [learner, peer].map((token, i) =>
          time("uploadAndScanMs", async () => {
            const id = await time("uploadAndFinalizeMs", () =>
              upload("sample-" + i, "application/octet-stream", data, token),
            );
            await waitState(id, "CLEAN");
          }),
        );
        const connections = db.$queryRaw<
          { total: number }[]
        >`SELECT count(*)::int AS total FROM pg_stat_activity WHERE datname=current_database()`;
        const actions = await Promise.allSettled([
          ...work,
          ...[learner, peer, teacher].map(async (token) => {
            for (let i = 0; i < 4; i++)
              await time("overviewMs", () => ok("/overview", "GET", token));
          }),
          time("facultyQueueMs", () => ok("/review-queue", "GET", teacher)),
        ]);
        const failures = actions.filter((a) => a.status === "rejected");
        await measurement("classroom-http", {
          students: 2,
          faculty: 1,
          failures: failures.length,
          databaseConnections: (await connections)[0].total,
          measurements,
        });
        expect(failures).toEqual([]);
      },
      150000,
    );
  },
);
