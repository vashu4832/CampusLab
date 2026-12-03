import { Router } from "express";
import type { Request, Response } from "express";
import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import { z } from "zod";
import { email, HttpError, type DB } from "./contracts.js";
import { tokenService, digest } from "./tokens.js";
export function authModule(
  db: DB,
  env: NodeJS.ProcessEnv,
  limit: (key: string) => Promise<boolean>,
) {
  const tokens = tokenService(env),
    router = Router();
  const origin = new URL(env.FRONTEND_ORIGIN ?? "http://127.0.0.1:15173")
    .origin;
  const opts = {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "strict" as const,
    path: "/api",
  };
  const cookieName = (type: string) =>
    "cl_" + (env.API_PORT ?? "14000") + "_" + type;
  const cookie = (req: Request, type: string) =>
    req.headers.cookie
      ?.split(";")
      .map((x) => x.trim())
      .find((x) => x.startsWith(cookieName(type) + "="))
      ?.slice(cookieName(type).length + 1);
  const dummy = bcrypt.hashSync(randomUUID(), 12);
  function clear(res: Response) {
    for (const t of ["access", "refresh"]) res.clearCookie(cookieName(t), opts);
  }
  router.use((req, res, next) => {
    const source = req.get("Origin");
    if (source && source !== origin) throw new HttpError(403, "Origin denied");
    if (source) {
      res.set({
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Credentials": "true",
      });
      res.vary("Origin");
    }
    if (req.method === "OPTIONS") {
      res
        .set({
          "Access-Control-Allow-Headers": "Content-Type, X-CampusLab",
          "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
        })
        .sendStatus(204);
      return;
    }
    if (
      !["GET", "HEAD"].includes(req.method) &&
      (source !== origin || req.get("X-CampusLab") !== "1")
    )
      throw new HttpError(403, "Request verification failed");
    next();
  });
  async function issue(accountId: string, sid: string) {
    return {
      access: await tokens.sign("access", accountId, sid),
      refresh: await tokens.sign("refresh", accountId, sid),
    };
  }
  function send(res: Response, pair: { access: string; refresh: string }) {
    for (const t of ["access", "refresh"] as const)
      res.cookie(cookieName(t), pair[t], {
        ...opts,
        maxAge: tokens.lifetime(t) * 1000,
      });
    res.sendStatus(204);
  }
  router.post("/auth/login", async (req, res) => {
    if (!(await limit("ip:" + digest(req.ip ?? ""))))
      throw new HttpError(429, "Try again later");
    const body = z
      .object({
        email,
        password: z
          .string()
          .min(1)
          .refine((v) => Buffer.byteLength(v) <= 72),
      })
      .parse(req.body);
    if (!(await limit("email:" + digest(body.email))))
      throw new HttpError(429, "Try again later");
    const account = await db.account.findUnique({
      where: { email: body.email },
    });
    const ok = await bcrypt.compare(
      body.password,
      account?.passwordHash ?? dummy,
    );
    if (!account || !ok) throw new HttpError(401, "Invalid email or password");
    const sid = randomUUID(),
      pair = await issue(account.id, sid);
    await db.refreshSession.create({
      data: {
        id: sid,
        accountId: account.id,
        digest: digest(pair.refresh),
        expiresAt: new Date(Date.now() + tokens.lifetime("refresh") * 1000),
      },
    });
    send(res, pair);
  });
  router.post("/auth/refresh", async (req, res) => {
    const raw = cookie(req, "refresh"),
      { accountId, sid } = await tokens.verify("refresh", raw);
    const pair = await issue(accountId, sid);
    const ok = await db.$transaction(async (tx) => {
      const changed = await tx.refreshSession.updateMany({
        where: {
          id: sid,
          accountId,
          digest: digest(raw!),
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: { digest: digest(pair.refresh) },
      });
      if (changed.count) return true;
      await tx.refreshSession.updateMany({
        where: { id: sid, accountId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return false;
    });
    if (!ok) {
      clear(res);
      throw new HttpError(401, "Session ended");
    }
    send(res, pair);
  });
  router.post("/auth/logout", async (req, res) => {
    for (const type of ["refresh", "access"] as const) {
      let claims;
      try {
        claims = await tokens.verify(type, cookie(req, type));
      } catch {
        continue;
      }
      await db.refreshSession.updateMany({
        where: { id: claims.sid, accountId: claims.accountId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      break;
    }
    clear(res);
    res.sendStatus(204);
  });
  router.use(async (req, res, next) => {
    const { accountId, sid } = await tokens.verify(
      "access",
      cookie(req, "access"),
    );
    const session = await db.refreshSession.findFirst({
      where: {
        id: sid,
        accountId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      select: { id: true },
    });
    if (!session) throw new HttpError(401, "Session ended");
    res.locals.accountId = accountId;
    res.locals.loginSessionId = sid;
    next();
  });
  router.get("/me", async (_req, res) =>
    res.json(
      await db.account.findUniqueOrThrow({
        where: { id: res.locals.accountId },
        select: {
          name: true,
          email: true,
          memberships: {
            where: { active: true },
            select: {
              institution: true,
              roleName: true,
              role: {
                select: { permissions: { select: { permission: true } } },
              },
            },
          },
        },
      }),
    ),
  );
  return router;
}
