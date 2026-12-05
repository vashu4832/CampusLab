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

## Coordinated recovery procedure

1. Schedule a write freeze. Disable ingress, stop writers including all workers, drain in-flight uploads and allow issued upload grants to expire. Record the time and the database, bucket, application revision, migration ledger and image digests. Keep signing keys and access credentials in a separately protected secret store.
2. From the frozen environment, run `pg_dump -Fc -f campuslab.dump` with a restricted operator connection to the chosen database. With the source MinIO settings and bucket in the environment, run `node --env-file=.env apps/api/test/recovery-objects.mjs backup BACKUP_DIRECTORY`. Supply a new directory. The manifest is written last. An incomplete directory is an invalid backup. Restrict access to both backup components and copy them together to encrypted offline storage. Record and independently protect hashes of the dump and manifest.
3. Keep ingress and workers disabled on an isolated target. Restore the dump to a **new empty** database with `pg_restore --single-transaction -d TARGET_DATABASE campuslab.dump`. Verify the nine migration checksums. Create an empty private destination bucket. Use a separate restore environment file outside the repository, accessible only to the recovery operator. Include the destination database and storage settings.
4. Run `node --env-file=ABSOLUTE_RESTORE_ENV_PATH apps/api/test/recovery-objects.mjs restore BACKUP_DIRECTORY`, followed by the same command with `verify`. Existing objects must match the manifest in size, SHA-256 and metadata. A different existing object causes failure. Following an interruption, leave the target closed and rerun restore and verification. A database-only restore is unsafe to serve.
5. With the target database URL in the separate restore environment, run `pnpm --filter @campuslab/api exec node --env-file=ABSOLUTE_RESTORE_ENV_PATH --import tsx test/verify-recovery-links.ts ABSOLUTE_BACKUP_DIRECTORY` from the root. This compares every clean artifact and submitted workspace snapshot with the manifest. Check immutable receipt history and authorization with representative accounts on the isolated target. Investigate missing references before opening access. This procedure covers current objects and their metadata. Version history, retention rules, IAM, bucket policies and encryption settings require separate configuration backups. Keep working originals available until recovery is signed off.

Run `node apps/api/test/recovery-drill.mjs` from the repository root to exercise disposable source and destination services. It uses generated credentials, a synthetic submission and locally installed images. It never reads the application database URL for its migration target. Set institutional RPO to the maximum permissible interval between successful coordinated backups and schedule backups accordingly. RTO includes provisioning, restoration, integrity checks and access testing. Neither target has been demonstrated at institutional data volume.

## Incident triage

Run `./scripts/desktop-health.ps1` from PowerShell for development, or add `-TestDatabase` for the regression database. The JSON contains state counts and oldest queued grading age. The unread count measures delivered notifications awaiting readers, not an asynchronous delivery backlog. Access these diagnostics on the operator host only.

| Signal | Investigation and recovery |
| --- | --- |
| Readiness returns 503 | Check the API log for the failing dependency name and elapsed time. Check Compose health, PostgreSQL connectivity, Redis PING and MinIO credentials before restarting clients. |
| Increasing scanning or rejected uploads | Inspect scanner health and signature age, then check the artifact scanner process. Keep pending evidence private and resume processing after recovery. |
| Queued grades age while CPU is idle | Check evaluation worker connectivity, Docker availability and image presence. Compare queued and running counts. Inspect a stale lease before allowing the worker's recovery loop to reclaim it. |
| Provisioning stalls or cleanup lags | Compare workspace rows awaiting cleanup with containers and volumes carrying the exact Desktop workspace ID label. Check the manager, socket volume and Docker memory pressure. Let the manager reconcile resources. Avoid global Docker prune. |
| Notifications appear late | Check the notice delivery timestamp, membership, subject grants, database clock and portal polling. Verify the session's institution before investigating the realtime connection. |

Keep incident exports to timestamps, request IDs, dependency names, state counts and elapsed times. Exclude cookies, signed URLs, submission contents, feedback and login details.

## Release verification order

Run the regression, classroom and IDE suites one at a time against the dedicated test database. Run the image scanner in a separate maintenance window when measuring latency. The Theia image contains Java archives. Its first scan can require a large Java database download in addition to the vulnerability database. Keep the scan reports and image IDs with the release evidence.

The manager accepts an optional `CAMPUSLAB_GATEWAY_IMAGE_ID` containing a full local `sha256:` image ID. To evaluate a gateway update, build it under a separate Desktop tag, inspect its image ID, set this variable only in the test shell, then run `pnpm test:phase4`. The installed gateway remains available for rollback. Scan and verify the exact candidate before promotion. The [release assessment](release-readiness.md) records the tested configurations and the outstanding institutional release gates.

For the December 5–6 Desktop gateway update, the rollback tag is `campuslab-desktop-gateway:rollback-d5b239e072f1`. If the promoted image causes an incident, drain active workspaces first. Retagging that saved image as `campuslab-desktop-gateway:1` affects newly provisioned gateways. It also restores the earlier package findings, so keep the rollback confined to the supervised Desktop environment.
