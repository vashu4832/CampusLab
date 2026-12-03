import type { Request, Response } from "express";
import { id, HttpError, type Tx, type DB } from "./contracts.js";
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
  ) {
    return async (req: Request, res: Response) => {
      const tenant = id.parse(req.params.institutionId),
        actor = String(res.locals.accountId);
      const committed: Array<() => void> = [];
      const result = await db.$transaction(
        async (tx) => {
          const membership = await tx.membership.findFirst({
            where: { institutionId: tenant, accountId: actor, active: true },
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
      committed.forEach((fn) => fn());
      res.json(result ?? { ok: true });
    };
  };
}
