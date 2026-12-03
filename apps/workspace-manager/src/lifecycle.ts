import { PrismaClient, type Workspace } from "@campuslab/api/client";
import { policy } from "@campuslab/api/policy";
import { objectStore } from "@campuslab/api/storage";
import { createHash } from "node:crypto";
import {
  provision,
  pause,
  snapshot,
  cleanup,
  isRunning,
} from "./containers.js";
export function lifecycle(db: PrismaClient, env: NodeJS.ProcessEnv) {
  const store = objectStore(env);
  const terminal = ["TERMINATED", "SUBMITTED", "EXPIRED", "FAILED"];
  async function retire(
    w: Workspace,
    state: "TERMINATED" | "FAILED" | "EXPIRED",
    error: string | null = null,
  ) {
    await db.workspace.update({
      where: { id: w.id },
      data: {
        state,
        command: null,
        error,
        accessDigest: null,
        ticketDigest: null,
      },
    });
  }
  return async function reconcile(id: string) {
    const w = await db.workspace.findUnique({
      where: { id },
      include: {
        session: {
          include: {
            assignment: {
              include: { version: { include: { practical: true } } },
            },
          },
        },
        member: true,
      },
    });
    if (!w || w.cleanedAt) return;
    if (terminal.includes(w.state)) {
      await cleanup(id);
      // A storage write can succeed just before a receipt transaction fails or is interrupted.
      await store.init();
      const kept = await db.workspaceSnapshot.findUnique({
        where: { workspaceId: id },
        select: { checksum: true },
      });
      const prefix = "workspace/" + id + "/";
      for await (const object of store.client.listObjectsV2(
        store.bucket,
        prefix,
        true,
      )) {
        if (
          object.name?.startsWith(prefix) &&
          object.name !== prefix + kept?.checksum
        )
          await store.client.removeObject(store.bucket, object.name);
      }
      await db.workspace.update({
        where: { id },
        data: { cleanedAt: new Date(), port: null },
      });
      return;
    }
    const a = w.session.assignment,
      now = new Date();
    const [login, grant] = await Promise.all([
      db.refreshSession.findFirst({
        where: {
          id: w.loginSessionId,
          accountId: w.member.accountId,
          revokedAt: null,
          expiresAt: { gt: now },
        },
      }),
      db.academicAccess.findFirst({
        where: {
          memberId: w.memberId,
          institutionId: w.institutionId,
          subjectId: a.version.practical.subjectId,
        },
      }),
    ]);
    if (
      w.expiresAt <= now ||
      w.session.endsAt <= now ||
      a.dueAt <= now ||
      w.session.state === "COMPLETED" ||
      !w.member.active ||
      w.member.roleName !== "STUDENT" ||
      !grant ||
      !login
    ) {
      await retire(w, "EXPIRED");
      return;
    }
    if (w.command === "TERMINATE") {
      await retire(w, "TERMINATED");
      return;
    }
    if (w.session.state !== "LIVE" && w.state === "SUSPENDED") {
      if (w.command)
        await db.workspace.updateMany({
          where: { id, command: w.command },
          data: { command: null },
        });
      return;
    }
    if (w.session.state !== "LIVE" && w.state !== "SUSPENDED") {
      if (w.state !== "RUNNING") {
        await retire(w, "EXPIRED");
        return;
      }
      await pause(id, true);
      await db.workspace.update({
        where: { id },
        data: {
          command: null,
          state: "SUSPENDED",
          ticketDigest: null,
          accessDigest: null,
        },
      });
      return;
    }
    if (w.command === "START") {
      if (w.state === "QUEUED")
        await db.workspace.updateMany({
          where: { id, state: "QUEUED" },
          data: { state: "PROVISIONING" },
        });
      try {
        const port = await provision(
          id,
          Number(env.API_PORT ?? 14000),
          w.runtime,
        );
        await db.workspace.updateMany({
          where: { id, state: "PROVISIONING", command: "START" },
          data: { state: "RUNNING", command: null, port, error: null },
        });
      } catch (e) {
        if (Date.now() - w.createdAt.getTime() > 300000) {
          await retire(
            w,
            "FAILED",
            "Workspace image or gateway failed to start",
          );
        } else throw e;
      }
      return;
    }
    if (w.command === "SUSPEND" || w.command === "RESUME") {
      await pause(id, w.command === "SUSPEND");
      await db.workspace.update({
        where: { id },
        data: {
          command: null,
          state: w.command === "SUSPEND" ? "SUSPENDED" : "RUNNING",
          error: null,
        },
      });
      return;
    }
    if (w.command === "SUBMIT") {
      try {
        const data = await snapshot(id),
          checksum = createHash("sha256").update(data.bytes).digest("hex");
        await store.init();
        await store.client.putObject(
          store.bucket,
          "workspace/" + id + "/" + checksum,
          data.bytes,
          data.bytes.length,
          { "Content-Type": "application/json" },
        );
        await db.$transaction(
          async (tx) => {
            const current = await tx.workspace.findUniqueOrThrow({
              where: { id },
              include: { member: true, session: true },
            });
            if (current.command !== "SUBMIT" || !current.requestId) return;
            if (
              current.expiresAt <= new Date() ||
              current.session.state !== "LIVE" ||
              current.member.roleName !== "STUDENT" ||
              !current.member.active
            )
              throw Error("Session closed");
            await tx.academicAccess.findFirstOrThrow({
              where: {
                institutionId: w.institutionId,
                memberId: w.memberId,
                subjectId: a.version.practical.subjectId,
              },
            });
            await tx.refreshSession.findFirstOrThrow({
              where: {
                id: w.loginSessionId,
                revokedAt: null,
                expiresAt: { gt: new Date() },
              },
            });
            const where = {
                institutionId: w.institutionId,
                memberId: w.memberId,
                assignmentId: a.id,
              },
              p = policy.parse(a.version.policy),
              number = (await tx.attempt.count({ where })) + 1;
            if (number > p.maxAttempts) throw Error("Attempt limit reached");
            const evidence = await tx.artifact.findMany({
              where: {
                ...where,
                state: "CLEAN",
                id: { in: w.artifactIds },
                evidence: null,
              },
            });
            if (
              evidence.length !== w.artifactIds.length ||
              (p.configuration.mode === "HYBRID" &&
                (!evidence.length ||
                  evidence.length > p.configuration.files.maxFiles ||
                  evidence.reduce((n, f) => n + f.bytes, 0) >
                    p.configuration.files.maxTotalBytes))
            )
              throw Error("Evidence unavailable");
            const receipt = await tx.attempt.create({
              data: { ...where, number, requestId: current.requestId },
            });
            await tx.workspaceSnapshot.create({
              data: {
                ...where,
                workspaceId: id,
                attemptId: receipt.id,
                checksum,
                bytes: data.bytes.length,
                fileCount: data.count,
              },
            });
            await tx.attemptFile.createMany({
              data: evidence.map((f) => ({
                ...where,
                attemptId: receipt.id,
                artifactId: f.id,
              })),
            });
            await tx.auditEvent.create({
              data: {
                institutionId: w.institutionId,
                actorId: current.member.accountId,
                action: "workspace.submitted",
                resourceId: receipt.id,
              },
            });
            await tx.workspace.update({
              where: { id },
              data: {
                state: "SUBMITTED",
                command: null,
                error: null,
                accessDigest: null,
                ticketDigest: null,
              },
            });
          },
          { isolationLevel: "Serializable" },
        );
      } catch {
        await db.workspace.updateMany({
          where: { id, command: "SUBMIT" },
          data: {
            command: null,
            error:
              "Submission failed. Check saved files, limits and session eligibility, then retry.",
          },
        });
      }
      return;
    }
    if (w.state === "RUNNING" && !(await isRunning(id)))
      await retire(w, "FAILED", "IDE stopped unexpectedly");
  };
}
