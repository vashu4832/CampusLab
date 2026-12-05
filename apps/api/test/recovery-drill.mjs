import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { resolve, join } from "node:path";
import process from "node:process";
import console from "node:console";
import { setTimeout as delay } from "node:timers/promises";
import { Client } from "minio";
import { objects } from "./recovery-objects.mjs";

// Uses only newly created container IDs. No application credentials or volumes.
const started = Date.now();
const cache = resolve(".turbo");
await mkdir(cache, { recursive: true });
const dir = await mkdtemp(join(cache, "recovery-"));
const ids = [];
const password = randomBytes(24).toString("hex");
const bucket = "drill";
const docker = (...args) =>
  execFileSync("docker", args, {
    encoding: "utf8",
    windowsHide: true,
    env: {
      ...process.env,
      POSTGRES_PASSWORD: password,
      MINIO_ROOT_PASSWORD: password,
    },
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
function start(...args) {
  const id = docker(
    "run",
    "-d",
    "--label",
    "campuslab.desktop.recovery=true",
    ...args,
  );
  ids.push(id);
  return id;
}
async function wait(probe) {
  for (let n = 0; n < 60; n++) {
    try {
      return await probe();
    } catch (err) {
      if (n === 59) throw err;
    }
    await delay(1000);
  }
}
async function environment() {
  const pg = start(
    "-p",
    "127.0.0.1::5432",
    "-e",
    "POSTGRES_PASSWORD",
    "postgres:16-alpine",
  );
  const minio = start(
    "-p",
    "127.0.0.1::9000",
    "-e",
    "MINIO_ROOT_USER=drill-user",
    "-e",
    "MINIO_ROOT_PASSWORD",
    "campuslab-desktop-artifact-storage",
    "server",
    "/data",
  );
  const client = new Client({
    endPoint: "127.0.0.1",
    port: Number(docker("port", minio, "9000/tcp").split(":").at(-1)),
    useSSL: false,
    accessKey: "drill-user",
    secretKey: password,
  });
  await wait(() =>
    docker("exec", pg, "pg_isready", "-h", "127.0.0.1", "-U", "postgres"),
  );
  await wait(() => client.listBuckets());
  await client.makeBucket(bucket);
  return { pg, client };
}
const sql = (pg, text) =>
  docker(
    "exec",
    pg,
    "psql",
    "-v",
    "ON_ERROR_STOP=1",
    "-U",
    "postgres",
    "-Atc",
    text,
  );
try {
  const source = await environment();
  const target = await environment();
  const [
    tenant,
    account,
    member,
    subject,
    draft,
    version,
    assignment,
    artifact,
    attempt,
  ] = Array.from({ length: 9 }, () => randomUUID());
  const bytes = randomBytes(4097);
  const hash = createHash("sha256").update(bytes).digest("hex");
  const key = "evidence/" + artifact + "/" + hash;
  const port = docker("port", source.pg, "5432/tcp").split(":").at(-1);
  const cli = resolve("node_modules/prisma/build/index.js");
  execFileSync(process.execPath, [cli, "migrate", "deploy"], {
    windowsHide: true,
    env: {
      ...process.env,
      DATABASE_URL: `postgresql://postgres:${password}@127.0.0.1:${port}/postgres`,
    },
  });
  await source.client.putObject(bucket, key, bytes, bytes.length, {
    "Content-Type": "application/octet-stream",
    "X-Amz-Meta-Drill": "sample",
  });
  sql(
    source.pg,
    `BEGIN;
    INSERT INTO "Institution"(id,slug,name) VALUES ('${tenant}','drill','Recovery drill');
    INSERT INTO "Account"(id,email,name,"passwordHash") VALUES ('${account}','drill@example.invalid','Drill','disabled');
    INSERT INTO "Membership"(id,"institutionId","accountId","roleName") VALUES ('${member}','${tenant}','${account}','STUDENT');
    INSERT INTO "AcademicUnit"(id,"institutionId",kind,code,name) VALUES ('${subject}','${tenant}','SUBJECT','DR','Recovery');
    INSERT INTO "Practical"(id,"institutionId","subjectId","authorId",title,instructions,mode,policy) VALUES ('${draft}','${tenant}','${subject}','${member}','Drill','Drill','FILE_UPLOAD','{}');
    INSERT INTO "PracticalVersion"(id,"institutionId","practicalId",revision,title,instructions,mode,policy) VALUES ('${version}','${tenant}','${draft}',1,'Drill','Drill','FILE_UPLOAD','{}');
    INSERT INTO "PracticalAssignment"(id,"institutionId","versionId","dueAt") VALUES ('${assignment}','${tenant}','${version}',now());
    INSERT INTO "Artifact"(id,"institutionId","assignmentId","memberId",filename,mime,bytes,state,checksum,"expiresAt") VALUES ('${artifact}','${tenant}','${assignment}','${member}','sample','application/octet-stream',4097,'CLEAN','${hash}',now());
    INSERT INTO "Attempt"(id,"institutionId","assignmentId","memberId",number,"requestId") VALUES ('${attempt}','${tenant}','${assignment}','${member}',1,'${randomUUID()}');
    INSERT INTO "AttemptFile"("institutionId","assignmentId","memberId","attemptId","artifactId") VALUES ('${tenant}','${assignment}','${member}','${attempt}','${artifact}');
    COMMIT;`,
  );
  const backup = join(dir, "objects");
  docker(
    "exec",
    source.pg,
    "pg_dump",
    "-Fc",
    "-U",
    "postgres",
    "-f",
    "/tmp/drill.dump",
    "postgres",
  );
  docker("cp", source.pg + ":/tmp/drill.dump", join(dir, "db.dump"));
  await objects("backup", source.client, bucket, backup);
  docker("cp", join(dir, "db.dump"), target.pg + ":/tmp/drill.dump");
  docker(
    "exec",
    target.pg,
    "pg_restore",
    "--single-transaction",
    "-U",
    "postgres",
    "-d",
    "postgres",
    "/tmp/drill.dump",
  );
  assert.equal(
    sql(
      target.pg,
      "SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL",
    ),
    "9",
  );
  assert.equal(
    sql(
      target.pg,
      `SELECT 'evidence/' || a.id || '/' || a.checksum FROM "AttemptFile" f JOIN "Artifact" a ON a.id=f."artifactId" WHERE f."attemptId"='${attempt}'`,
    ),
    key,
  );
  await assert.rejects(objects("verify", target.client, bucket, backup), (e) =>
    ["NotFound", "NoSuchKey"].includes(e.code),
  );
  await objects("restore", target.client, bucket, backup);
  await objects("restore", target.client, bucket, backup); // Repeat after interruption.
  await objects("verify", target.client, bucket, backup);
  const restorePort = docker("port", target.pg, "5432/tcp").split(":").at(-1);
  execFileSync(
    process.execPath,
    ["--import", "tsx", "test/verify-recovery-links.ts", backup],
    {
      cwd: resolve("apps/api"),
      windowsHide: true,
      env: {
        ...process.env,
        DATABASE_URL: `postgresql://postgres:${password}@127.0.0.1:${restorePort}/postgres`,
      },
    },
  );
  console.log(
    JSON.stringify({
      restoredReceipts: 1,
      verifiedObjects: 1,
      missingObjectDetected: true,
      metadataVerified: true,
      resumePassed: true,
      elapsedMs: Date.now() - started,
    }),
  );
} finally {
  const errors = [];
  for (const id of ids.reverse()) {
    try {
      docker("rm", "-fv", id);
    } catch (err) {
      errors.push(err);
    }
  }
  await rm(dir, { recursive: true, force: true });
  if (errors.length) {
    process.stderr.write("Drill container cleanup failed\n");
    process.exitCode = 1;
  }
}
