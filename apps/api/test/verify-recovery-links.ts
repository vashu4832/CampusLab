import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

// Run only with the isolated restore environment, before allowing writes.
const dir = process.argv[2];
assert.ok(
  dir && process.env.DATABASE_URL,
  "Provide a backup directory and the restored database URL",
);
type Entry = { key: string; sha256: string; size: number };
const entries: Entry[] = JSON.parse(
  await readFile(join(dir, "objects.json"), "utf8"),
);
const manifest = new Map(entries.map((entry) => [entry.key, entry]));
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
try {
  const rows = await db.$queryRaw<Entry[]>`
    SELECT 'evidence/' || id || '/' || checksum AS key, checksum AS sha256, bytes AS size
    FROM "Artifact" WHERE state='CLEAN'
    UNION ALL
    SELECT 'workspace/' || "workspaceId" || '/' || checksum, checksum, bytes
    FROM "WorkspaceSnapshot"`;
  for (const row of rows) {
    const item = manifest.get(row.key);
    assert.ok(item, "Restored database references a missing object");
    assert.equal(
      item.sha256,
      row.sha256,
      "Referenced object checksum mismatch",
    );
    assert.equal(item.size, row.size, "Referenced object length mismatch");
  }
  console.log(JSON.stringify({ verifiedDatabaseReferences: rows.length }));
} finally {
  await db.$disconnect();
}
