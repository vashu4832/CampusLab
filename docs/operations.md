# Desktop operations and recovery

Use the Desktop repository and the Compose project campuslab-desktop. PostgreSQL listens on 15432, Redis on 16379, private MinIO on 19000 and ClamAV on 13310. Keep the API and gateway ports on loopback. Run database migrations before starting the application. The workspace images and setup commands are in README.md. Start all workers with pnpm dev. After updating a worker entry point or dependency, restart the Desktop dev process.

## Deployment checks

1. Start Docker Desktop using Linux containers. Run docker compose -p campuslab-desktop up -d --wait.
2. Run pnpm install --frozen-lockfile, pnpm db:generate, pnpm db:migrate, pnpm typecheck, pnpm lint and pnpm build.
3. Make sure the test database has the current migrations. pnpm test:phase1 applies pending test migrations. Start the workers and run pnpm test:regression and pnpm test:phase4. Run pnpm --filter @campuslab/evaluation-worker exec node --import tsx check-runtimes.mjs to check all grading runtimes.
4. Check /api/ready through ports 14000 and 15173. Independently check scanner signatures and the upload-and-quarantine journey. Readiness covers PostgreSQL, Redis and object storage. Workspace, grading and scanner acceptance tests exercise additional services.
5. Inspect Docker resources using their ownership labels. Completed runs should leave no containers labeled campuslab.desktop.evaluation=true. The workspace lifecycle worker reconciles containers and socket volumes labeled campuslab.desktop.workspace.

## Backup and restore

Quiesce application writes and allow in-flight storage promotions and submissions to finish. Back up both the PostgreSQL database and the private MinIO bucket from the same maintenance window. Use pg_dump in custom format and an authenticated MinIO mirror to a separately protected, encrypted location. Record the migration ledger, pinned image digests and backup timestamp. Back up configuration and signing keys separately in a secret store. Restrict access to grade history, evaluator notes and student files.

Restore into a fresh, isolated database and object bucket first. Use pg_restore --exit-on-error, verify migration checksums, and compare receipt counts, snapshot hashes and linked evidence checksums. Run the API and a worker against the isolated services, authorize a representative student and faculty download, then compare the restored file bytes with the recorded SHA-256. Keep the original deployment available until recovery is signed off. Stored workspace snapshots contain submitted work. Temporary, unsubmitted workspace files have no durable backup.

## Security and deployment limits

The host workspace and evaluation workers can operate Docker. Restrict their operating-system accounts and access to their queues and database credentials. Student containers have no Docker socket, external network, privileged mode or host directory mounts. Each automated test runs in a separate restricted container; file-upload evidence never enters the execution worker. Serve workspace snapshots and opaque evidence as attachments after a fresh authorization check. Expiry of a signed URL sets the remaining lifetime of an already-issued download.

Single-machine Desktop results establish local behavior. Public deployment needs TLS, per-service production credentials, monitoring, an independent backup restore, explicit retention policy, image vulnerability scanning and measured concurrent classroom load.

The December 5 registry audit initially reported three high-severity package paths. The lockfile selects patched ws, effect and decode-uri-component versions, updates csv-parse and updates the affected minimatch range. The query-string 7 compatibility patch imports the patched ESM decoder on Node 24. A repeat audit returned zero critical, zero high, zero low and three moderate advisories in stream-json 1.x, through MinIO's bucket-notification listener. CampusLab uses PostgreSQL and its workers for notifications. The application does not call the MinIO listener. Follow MinIO SDK compatibility before upgrading that parser across major versions.

The PostgreSQL warning was traced with NODE_OPTIONS=--trace-deprecation to pg Client.query through @prisma/adapter-pg PgTransaction.performIO and Prisma's query interpreter. It remains visible on the current versions. Re-test the adapter and relation queries before upgrading to pg 9. The readiness probe uses separate clients for PostgreSQL, Redis and MinIO.
