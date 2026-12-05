import type { Request, Response } from "express";
import { id, HttpError, type Tx, type DB } from "./contracts.js";
import { setTimeout as delay } from "node:timers/promises";
export type Context = {
  tx: Tx;
  tenant: string;
  actor: string;
  loginSessionId: string;
  member: string;
  permissions: Set<string>;
  afterCommit: (callback: () => void) => void;
};
export function scoped(db: DB) {
  return function run(
    permission: string | undefined,
    operation: (c: Context, req: Request) => Promise<unknown>,
    retryWriteConflict = false,
  ) {
    return async (req: Request, res: Response) => {
      const tenant = id.parse(req.params.institutionId),
        actor = String(res.locals.accountId);
      for (let attempt = 1; ; attempt++) {
        const committed: Array<() => void> = [];
        let result: unknown;
        try {
          result = await db.$transaction(
            async (tx) => {
              const membership = await tx.membership.findFirst({
                where: {
                  institutionId: tenant,
                  accountId: actor,
                  active: true,
                },
                include: { role: { include: { permissions: true } } },
              });
              if (!membership)
                throw new HttpError(403, "Institution access denied");
              const permissions = new Set(
                membership.role.permissions.map((p) => p.permission),
              );
              if (permission && !permissions.has(permission))
                throw new HttpError(403, "Permission denied");
              return operation(
                {
                  tx,
                  tenant,
                  actor,
                  loginSessionId: res.locals.loginSessionId,
                  member: membership.id,
                  permissions,
                  afterCommit: (fn) => {
                    committed.push(fn);
                  },
                },
                req,
              );
            },
            { isolationLevel: "Serializable", timeout: 15000 },
          );
        } catch (error) {
          const failure = error as { code?: string; cause?: { kind?: string } };
          if (
            failure.code !== "P2034" &&
            failure.cause?.kind !== "TransactionWriteConflict"
          )
            throw error;
          if (!retryWriteConflict || attempt >= 3)
            throw new HttpError(409, "Conflicting change. Please retry.");
          await delay(attempt * 30 + Math.random() * 30);
          continue;
        }
        committed.forEach((fn) => fn());
        res.json(result ?? { ok: true });
        return;
      }
    };
  };
}
