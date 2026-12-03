import { z } from "zod";
import type { PrismaClient, Prisma } from "../generated/prisma/client.js";
export type DB = PrismaClient;
export type Tx = Prisma.TransactionClient;
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
export const email = z.email().trim().toLowerCase().max(254);
export const password = z
  .string()
  .min(12)
  .refine((s) => Buffer.byteLength(s) <= 72, "Password exceeds 72 bytes");
export const name = z.string().trim().min(1).max(120);
export const code = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .regex(/^[a-z0-9_-]+$/i)
  .toUpperCase();
export const role = z.enum(["ADMIN", "FACULTY", "STUDENT"]);
export const id = z.uuid();
export function audit(
  tx: Tx,
  institutionId: string,
  actorId: string,
  action: string,
  resourceId: string,
) {
  return tx.auditEvent.create({
    data: { institutionId, actorId, action, resourceId },
  });
}
