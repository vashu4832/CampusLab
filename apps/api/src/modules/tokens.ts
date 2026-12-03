import { SignJWT, jwtVerify } from "jose";
import { randomUUID, createHash } from "node:crypto";
import { z } from "zod";
import { HttpError } from "./contracts.js";
const config = z
  .object({
    ACCESS_SECRET: z.string().min(32),
    REFRESH_SECRET: z.string().min(32),
    ACCESS_SECONDS: z.coerce.number().int().positive().default(900),
    REFRESH_SECONDS: z.coerce.number().int().positive().default(604800),
  })
  .refine((v) => v.ACCESS_SECRET !== v.REFRESH_SECRET);
export function tokenService(env: NodeJS.ProcessEnv) {
  const c = config.parse(env);
  const key = (type: "access" | "refresh") =>
    Buffer.from(type === "access" ? c.ACCESS_SECRET : c.REFRESH_SECRET);
  const lifetime = (type: "access" | "refresh") =>
    type === "access" ? c.ACCESS_SECONDS : c.REFRESH_SECONDS;
  async function sign(type: "access" | "refresh", sub: string, sid: string) {
    return new SignJWT({ sid })
      .setProtectedHeader({ alg: "HS256", typ: type + "+jwt" })
      .setSubject(sub)
      .setIssuer("campuslab")
      .setAudience("campuslab-" + type)
      .setJti(randomUUID())
      .setIssuedAt()
      .setExpirationTime(Math.floor(Date.now() / 1000) + lifetime(type))
      .sign(key(type));
  }
  async function verify(type: "access" | "refresh", token?: string) {
    try {
      const { payload } = await jwtVerify(token ?? "", key(type), {
        algorithms: ["HS256"],
        typ: type + "+jwt",
        issuer: "campuslab",
        audience: "campuslab-" + type,
        requiredClaims: ["exp", "iat", "jti", "sub", "sid"],
      });
      return {
        accountId: z.uuid().parse(payload.sub),
        sid: z.uuid().parse(payload.sid),
      };
    } catch {
      throw new HttpError(401, "Sign in required");
    }
  }
  return { sign, verify, lifetime };
}
export const digest = (s: string) =>
  createHash("sha256").update(s).digest("hex");
