import { Server } from "socket.io";
import type { Server as HttpServer } from "node:http";
import { tokenService } from "./tokens.js";
import { id, type DB } from "./contracts.js";
export function realtime(server: HttpServer, db: DB, env: NodeJS.ProcessEnv) {
  const origin = env.FRONTEND_ORIGIN ?? "http://127.0.0.1:15173",
    tokens = tokenService(env);
  const io = new Server(server, {
    path: "/api/live",
    serveClient: false,
    allowRequest: (r, done) => done(null, r.headers.origin === origin),
    transports: ["websocket"],
  });
  const name = "cl_" + (env.API_PORT ?? "14000") + "_access=";
  async function identity(header: string, tenant: string) {
    const raw = header
      .split(";")
      .map((c) => c.trim())
      .find((c) => c.startsWith(name))
      ?.slice(name.length);
    const claims = await tokens.verify("access", raw);
    const member = await db.membership.findFirstOrThrow({
      where: {
        institutionId: tenant,
        active: true,
        accountId: claims.accountId,
        account: {
          sessions: {
            some: {
              id: claims.sid,
              revokedAt: null,
              expiresAt: { gt: new Date() },
            },
          },
        },
      },
      select: { id: true },
    });
    return member.id;
  }
  io.use(async (s, next) => {
    try {
      const tenant = id.parse(s.handshake.auth.institutionId);
      await identity(s.handshake.headers.cookie ?? "", tenant);
      s.data.tenant = tenant;
      next();
    } catch {
      next(new Error("Session access denied"));
    }
  });
  io.on("connection", (s) => {
    void s.join(s.data.tenant);
  });
  return {
    close: () => io.close(),
    signal: (tenant: string, subjectId: string) => {
      void (async () => {
        for (const socket of io.of("/").sockets.values()) {
          if (socket.data.tenant !== tenant) continue;
          try {
            const memberId = await identity(
              socket.handshake.headers.cookie ?? "",
              tenant,
            );
            const grant = await db.academicAccess.findFirst({
              where: { institutionId: tenant, subjectId, memberId },
              select: { memberId: true },
            });
            if (grant) socket.emit("sessions.changed");
          } catch {
            socket.disconnect(true);
          }
        }
      })().catch(() => {
        /* REST polling recovers missed invalidations. */
      });
    },
  };
}
