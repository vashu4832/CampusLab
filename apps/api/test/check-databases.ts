import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

const root = new URL("../../../prisma/migrations/", import.meta.url);
const migrations = (await readdir(root, { withFileTypes: true }))
  .filter((e) => e.isDirectory())
  .map((e) => e.name)
  .sort();
const url = new URL(process.env.DATABASE_URL!);
assert.equal(url.host, "127.0.0.1:15432");
assert.equal(url.pathname, "/campuslab");
for (const database of ["campuslab", "campuslab_phase1_test"]) {
  url.pathname = "/" + database;
  const db = new PrismaClient({
    adapter: new PrismaPg({
      connectionString: url.href,
      connectionTimeoutMillis: 45000,
    }),
  });
  try {
    const [identity] = await db.$queryRaw<
      Array<{ name: string }>
    >`SELECT current_database() AS name`;
    assert.equal(identity.name, database);
    const ledger = await db.$queryRaw<
      Array<{
        migration_name: string;
        checksum: string;
        finished_at: Date | null;
        rolled_back_at: Date | null;
      }>
    >`SELECT migration_name,checksum,finished_at,rolled_back_at FROM _prisma_migrations ORDER BY migration_name`;
    assert.deepEqual(
      ledger.map((e) => e.migration_name),
      migrations,
    );
    for (const row of ledger) {
      assert.ok(row.finished_at && !row.rolled_back_at);
      const sql = await readFile(
        new URL(row.migration_name + "/migration.sql", root),
        "utf8",
      );
      assert.ok(
        [sql, sql.replace(/\r\n/g, "\n"), sql.replace(/\r?\n/g, "\r\n")].some(
          (s) => createHash("sha256").update(s).digest("hex") === row.checksum,
        ),
        row.migration_name,
      );
    }
    await db.labSession.count();
    await db.attempt.count();
    await db.workspace.count();
    await db.workspaceSnapshot.count();
    await db.rubric.count();
    await db.gradeRevision.count();
    await db.evaluationRun.count();
    await db.notification.count();
    console.log(
      database +
        ": " +
        ledger.length +
        " finished migrations match the repository; session, submission, workspace, grading and inbox tables readable",
    );
  } finally {
    await db.$disconnect();
  }
}
