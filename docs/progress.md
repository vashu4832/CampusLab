# Development progress

## Phase 0

Initial inspection found an empty directory. Initialized Git and a pnpm workspace with Turborepo. The API, web client and three worker entry points live under apps. Each worker uses the shared BullMQ runtime and a dedicated foundation queue.

Migration 202611300001_foundation creates Institution and its unique slug. The API exposes GET /api/health and GET /api/ready. The web page polls readiness and supports manual refresh. No academic or identity data is exposed.

Phase 0 passed on the isolated campuslab-desktop project. Migration 202611300001_foundation applied on PostgreSQL port 15432. The status endpoint successfully queried the Institution table after PostgreSQL was recreated with its health check and named volume. Each of the three workers completed a ping job through Redis port 16379. The pinned MinIO source image built successfully. The storage test created a temporary bucket on port 19000, wrote and read back an object, then removed both.

All five applications started. The web page returned HTTP 200, and readiness changed from HTTP 503 during storage startup to HTTP 200 through both the API (14000) and web proxy (15173). All six TypeScript checks, ESLint, both HTTP tests and both production builds passed locally.

## Phase 1

Migration 202611300002_phase1 applied to Desktop PostgreSQL on port 15432. The API supports cookie login, refresh and logout, multiple institution memberships, database role permissions, membership and subject scoping, academic hierarchy management, roster import, enrollment, teaching assignments and transactional audit history. The React portal supports administrator, student and faculty views. Operators provision the first administrator through the bootstrap command.

Six acceptance scenarios passed against campuslab_phase1_test, including headless Edge journeys for an administrator and student. The suite covers token expiry and invalid signatures, refresh rotation and replay revocation, logout, CSRF, scoped subject lists and direct reads, cross-institution access denial, deactivation, multiple memberships and transactional CSV rollback. All six package typechecks, ESLint, both production builds and both foundation HTTP tests passed locally. The live Desktop readiness endpoint returned HTTP 200.

Scope is one role per institution membership. A faculty assignment or student enrollment applies to one section-specific subject offering. Roster imports accept up to 25 rows per request. Phase 2 introduces versioned practicals, artifact uploads and submission history.

## Phase 2

Migration 202611300003_practicals was applied on the Desktop database. The API and portal now support subject-scoped faculty drafts, optimistic revision checks, immutable publication snapshots, deadline-bound assignments, signed direct uploads, asynchronous inspection, immutable attempts and faculty review. All three execution modes have validated configurations. File-only assignments can be submitted now; workspace and hybrid execution depend on Phase 4.

The signed POST fixes the object key, MIME and byte range. ClamAV runs inside the Desktop Compose project on port 13310. The scanner uses PostgreSQL for pending work, BullMQ for delivery and MinIO for private evidence. TypeScript, ESLint and production builds passed. Live integration checks passed for publication and scope, rejection and quarantine, signed downloads, retry-safe receipts and retained resubmissions. All four Phase 2 acceptance scenarios passed against the Desktop test services, including a complete Edge upload, scan, submission and receipt journey. Phase 3 sessions and attendance are next.

## Phase 3

Migration 202612010001_sessions applied to the Desktop application database. The API and portal now support scheduling, revision-checked lifecycle changes, live student joining, faculty roster monitoring, attendance corrections with immutable history, and persistent session notices. Socket.IO checks origin, session, institution and subject access. Clients refetch authoritative state after invalidation and poll every 15 seconds.

TypeScript, ESLint and both production builds passed. The first two combined integration runs stopped at the isolated test database connection before running scenarios. Desktop PostgreSQL reported healthy, and its test migration ledger was intact. A run with a longer database connection timeout is pending. Browser workspace provisioning, evaluation, analytics and production readiness remain outstanding.

## December 3 regression gate

The four stopped Desktop containers were started using their existing volumes. Both development and test migration ledgers contain the same four completed migrations, with matching SQL checksums. Submitted attempts and session tables are readable in both databases. Uncached TypeScript checks passed in all six TypeScript packages, ESLint passed, and both the API and web production builds passed. The homepage and direct and proxied readiness endpoints returned HTTP 200. The two foundation HTTP tests, all three worker ping jobs, the authenticated MinIO object round-trip and all six Phase 1 acceptance scenarios passed. FreshClam installed signature version 28200. A requested serial reload completed and activated 3,628,218 signatures. The full regression runner verifies both migration ledgers, the foundation workers, storage, authentication, practicals, session events, browser receipts and live readiness.

Phases 0–3 verified on December 3. The full pnpm test:regression run exited 0. All 13 tests passed (2 foundation, 6 identity and academic, 5 integrated practical, session and Edge scenarios). Both database ledgers, all three foundation queue jobs, authenticated MinIO round-trip, six uncached package typechecks, ESLint, both builds and final readiness checks passed. ClamAV reported 1.4.7/28200 after reload and the suite confirmed clean and quarantined results. This supersedes the earlier pending Phase 3 verification.

## Phase 4 Desktop workspaces

### Implementation

Workspace migration 202612030001_workspaces is applied to both Desktop databases. The institution API queues provisioning from the published practical template. The host manager runs Eclipse Theia 1.77.0 in a private non-root Docker container and creates a separate, loopback-only gateway. The student portal exposes create, launch, suspend, resume, terminate and submit. Assigned faculty can monitor student status and download immutable submitted snapshots. Session state, subject enrollment, login, deadlines and capacity determine access.

### Verification on December 3

- After the workspace migration, the combined Phase 0–3 regression passed again with all 13 tests, worker and storage checks, six uncached TypeScript checks, ESLint, API and web builds, both five-entry migration ledgers, and direct and proxied readiness.
- The template test executed C, C++, Java, Python, SQLite, PHP and the web starter inside the restricted image. Inspection verified non-root execution, a read-only root, dropped capabilities, 1 CPU, 768 MiB memory, 160 processes, bounded project storage and loopback-only network interfaces.
- The two Phase 4 integration scenarios passed together. An enrolled student opened Theia from the actual portal in Edge, edited and saved main.py, executed it in the same container, suspended and resumed, then submitted. The downloaded snapshot contained the exact browser edit. Peer launch and download were denied. An anonymous gateway request returned 403. Expiration removed both containers and their socket volume.
- The hybrid scenario used clean scanned evidence, rejected submission without evidence, and linked the file and workspace snapshot to a single immutable receipt. A retry preserved the receipt. Pausing the lab suspended the workspace, a paused session rejected resume, and explicit termination cleaned its resources.
- The final two-scenario run also stopped a labeled test IDE, observed its failure in the student-facing API, checked cleanup, provisioned a replacement and terminated it. The suite exited 0 in 130 seconds. An independent Docker and database check found zero remaining test containers, socket volumes or workspace rows awaiting cleanup.
- Verification caught and corrected the nginx hostname limit, Theia-specific connection cookie forwarding, native binary execution in scratch storage, and connection draining on suspend.

The final regression run after the recovery test exited 0. The session, submission and workspace tables were readable in both databases. The PostgreSQL client emitted a deprecation warning about overlapping queries on a single connection during integration testing.

### Operating limits

This Desktop deployment defaults to one active workspace. The earlier of two hours, session end and assignment deadline closes access. Suspending preserves the temporary project. Container or host loss discards unsubmitted files. Submissions are bounded to 512 entries, 2 MiB per file and 8 MiB total. Faculty monitor status and submitted work. Multi-host scheduling, public HTTPS ingress and concurrent classroom load have not been validated. See [setup and isolation](security/workspace-isolation.md) and [workspace API](api/workspaces.md).



## December 5 implementation

The initial Git worktree was clean. The five migrations and existing scoped API, receipt, scanner and workspace modules form the baseline. Evaluation and notification workers currently have foundation queues. The implementation order is universal attachments, grading and rubric history, scoped analytics and notifications, portal redesign, then security review and regression verification.

The student uploader now accepts multiple files by picker or drop. New intents always sign opaque bytes and enforce a 10 MiB individual limit, existing count and aggregate quotas, sanitized names and a per-member reservation rate. The scanner still promotes only the exact bytes checked by ClamAV. Existing receipt and workspace submission contracts are retained. No schema migration was needed for this change.

Manual grading and rubric publication are integrated into submission receipts. The development and test databases accepted the additive grading migration. All six typechecks and both builds passed. Six live practical scenarios passed, including the 10 MiB boundary, scan and quarantine, scoped download, private drafts, weighted marks, grade publication and denial of peer access. The execution worker and its test-plan migration are implemented; the real Theia regression now checks passing and failing cases against the submitted Python snapshot.

The evaluation worker passed real C, C++, Java, Python, SQLite, Node/JavaScript and PHP cases. Both Phase 4 Edge/Docker scenarios passed with a scored Python snapshot. The inbox migration is applied in development and test. Seven practical integration scenarios passed with scoped analytics, publication notifications and read-state isolation. Security verification traced the overlapping-query warning to concurrent calls inside Prisma's PgTransaction query interpreter. Package upgrades and the final redesigned-browser tests are undergoing verification.

### December 5 final Desktop verification

| Check | Result |
| --- | --- |
| Migration integrity | Both development and test databases had nine finished migrations with matching checksums. The new grading, evaluation and notification tables were readable in both. All four new migrations were additive. |
| Static checks and builds | Six package TypeScript checks, ESLint and uncached API and web production builds passed. |
| Combined regression | Foundation tests, worker pings, private object-storage checks, six identity/academic scenarios and seven practical, session, grading and analytics scenarios passed. |
| Browser workflows | Edge verified a student upload and receipt, faculty publication and the student's feedback on a 390-pixel viewport. The separate two-scenario workspace suite passed in 157 seconds, including real Theia editing, snapshot submission, graded execution, authorization, hybrid evidence, expiry and recovery. |
| Sandbox and cleanup | Both the workspace template probe and isolated grading checks passed for seven runtimes. Docker returned no labeled workspace containers, workspace volumes, grading containers or probes after testing. The test database contained zero workspaces awaiting cleanup. |
| Services | Both direct and web-proxied API readiness returned ready. Desktop PostgreSQL and ClamAV reported healthy. Redis and MinIO passed application checks. ClamAV reported signature database 28200 dated December 3. |
| Performance sample | A tenant-filtered receipt query sorted by submission time returned two rows from 45 test receipts in 0.541 ms of PostgreSQL execution time with five shared-buffer hits. PostgreSQL chose a sequential scan at this size. This sample does not establish classroom throughput. |
| Recovery | A custom-format test database backup restored into a scratch database. Ledger, receipt, grade and snapshot counts matched before the ninth migration. The final scratch database lookup returned no rows. The paired PostgreSQL and MinIO restore remains untested. |
| Dependency audit | Zero critical or high advisories remained. Three moderate stream-json advisories remain through the MinIO SDK. See the operations notes for exposure and the PostgreSQL driver warning. |

The implementation and verification used the Desktop checkout and Compose project. Git whitespace checks passed. The new and modified files remain in the working tree. Instructions for local startup are in [the README](../README.md). See [grading and execution APIs](api/evaluations.md), [analytics and notifications](architecture/analytics-and-notifications.md), [upload security](security/file-upload-security.md) and [operations](operations.md) for implementation and deployment details.

The local gates exercise representative workflows. They do not individually exercise every visible control, including the faculty source-preview widget, or establish full accessibility conformance. Public HTTPS, image vulnerability scanning, multi-host operation, classroom concurrency, and coordinated object-storage disaster recovery need separate verification.

## December 5–6, 2026 — Phase 7.1 release verification

The initial Desktop worktree was clean. Both PostgreSQL ledgers still match all nine migration files. No migration or deployment database was reset. The release assessment is **hold for institutional deployment**. See [release evidence and blockers](release-readiness.md) and [incident and recovery procedures](operations.md).

- The combined sequential regression passed all six TypeScript tasks, ESLint, both uncached production builds, two foundation tests, six identity/academic scenarios, seven practical/session/grading/analytics scenarios, worker pings, object-storage checks and direct/proxied readiness. A previous run that overlapped the synthetic load suite failed. Run these suites sequentially when comparing their outcomes.
- Both browser IDE scenarios passed, including faculty source preview of a real student edit. Mobile upload and feedback, keyboard cancellation and focus return, inbox read state, dashboard period changes, rubric creation/edit/publication and grade publication were exercised in Edge. Both themes passed the sign-in accessibility checks. Full assistive-technology acceptance remains open.
- A simultaneous write probe exposed driver-adapter serialization conflicts. The affected replay-safe operations now retry known rollbacks. The paired provisioning test initially failed under contention. With serialized workspace admission, both students obtained IDEs in 26.7 and 29.1 seconds, both grading requests completed, and both workspaces were cleaned. The default capacity remains one. Seven runtime checks and network, process identity, Docker-socket and timeout checks passed.
- The disposable recovery drill passed with nine migrations, a linked synthetic receipt, byte verification, metadata verification, detection of an absent object after database restore and an idempotent retry. The final run took 177 seconds. No user data was used in the drill.
- The package audit found zero high or critical advisories and three moderates. The infrastructure image inventory found critical/high findings, including server-level MinIO advisories. Hardware, timing samples, dependency compatibility, container scan evidence and release gates are recorded in the release assessment.
- The Desktop gateway was rebuilt with fixed distribution packages. Its 13 high findings cleared. After two editor timeouts under maintenance load, both IDE scenarios passed on the exact candidate in isolation. Its verified manifest became the Desktop default with an explicit rollback tag. A subsequent disposable recovery rehearsal with credentials supplied through the process environment also passed in 33 seconds.
- The complete six-image scan, including the Theia image's Java archives, finished December 6. The installed images had 34 critical and 596 high findings after the gateway update. Theia/grading alone had 27 critical and 489 high. The final readiness and cleanup checks passed. The full report also links the inventory of 58 HTTP registrations and identifies the evidence still required for institutional sign-off.
