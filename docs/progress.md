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


