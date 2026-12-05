# CampusLab institutional release assessment

**Decision: hold institutional deployment.** The Desktop build is suitable for supervised engineering verification on loopback. Critical and high findings in the actual runtime images prevent a production recommendation. A browser workflow passing on one machine establishes neither institutional capacity nor full accessibility conformance.

## Security review

The [HTTP route inventory](security/api-route-inventory.md) maps 58 registrations to their outer guards and source files. The integration suites verify the role, tenant and ownership cases summarized below. This inventory is a source-level review; the suite does not exhaust every role/resource combination on every route.

| Surface | Controls and evidence | Outstanding exposure |
| --- | --- | --- |
| Login, refresh, logout, profile | The API verifies issuer, audience, token type and expiry. Access requires an active database session. Refresh rotates the digest. Credentialed browser mutations require the configured origin and a custom header. Login limits apply to both IP and email. | Validate secure cookies, TLS termination, proxy source addresses and classroom NAT login behavior on the intended ingress. Desktop loopback has different trust boundaries. |
| Academic directory, grants and memberships | Institution routes resolve active membership and role permissions in the database. Academic mutation and cross-institution restrictions are covered by integration tests. | Changes to route mounting, grants or role definitions require negative authorization tests. The public release candidate has no independent penetration-test sign-off. |
| Practicals, sessions, attendance and notifications | Faculty subject grants and student ownership constrain records and mutations. The regression includes peer access, session changes, private notifications, role dashboards and multi-institution analytics. | Monitor revocation and delayed notification delivery on the actual network. |
| Uploads, receipts, evidence and source review | Bounded opaque uploads use server-chosen object keys and short-lived grants. The scanner checks size, scans raw bytes and promotes clean evidence. Receipt and snapshot downloads reauthorize the requester. Submitted source appears as escaped text. | An already-issued download remains usable until its short expiry. Keep the bucket private. Evidence storage is affected by the image findings below. |
| Rubrics, grades and automated runs | Subject-scoped faculty permission, immutable grade revisions and expected revision checks guard writes. Tests deny student and unassigned-faculty changes, verify private notes stay private and confirm marks after publication. The grading worker verifies snapshot hashes and uses bounded network-isolated containers. | Workers are trusted Docker operators. Restrict host access and isolate the production worker fleet before accepting untrusted institutional workloads. |
| Browser IDE and gateway | Tickets are time-limited and exchanged once. The gateway rechecks the session, member, enrollment, host and expiry. The template and grading probes exercise non-root execution, network isolation, resource limits and lack of a Docker socket. | Workspace URLs and gateway routing assume loopback. A TLS workspace gateway and its cookie behavior need deployment-specific validation. |
| Secrets, SSRF, XSS and logging | Secrets are generated locally. API login cookies are HTTP-only. Service endpoints come from trusted configuration. Uploaded filenames are display data and snapshot preview uses React text rendering. API responses now disable MIME sniffing and referrers. Failure logs use a request ID, route template and error classification. | Replace development credentials. Use least-privilege database/storage accounts, a secret store and access-controlled logs. Test institutional ingress and review new URL-fetching or rendering paths before release. |

## Operating evidence

The sequential release gate passed six TypeScript tasks, ESLint, both production builds, both nine-entry migration ledgers, two foundation tests, six identity/academic scenarios and seven practical/session/grading/analytics scenarios. The IDE suite separately passed two scenarios using real containers. Its faculty check read back the exact Python edit made in Edge. The mobile journey covered upload, inspection, receipt, published feedback and horizontal overflow. Faculty controls exercised in Edge included rubric draft creation and editing, publication, grade entry, inbox read state and activity period selection. The light/dark sign-in contrast result covers that specific button. Keyboard and accessibility-tree results are representative rather than a screen-reader certification of the full portal or Theia.

The recovery drill constructs separate disposable source and restore services with generated credentials. It applies the real migrations, creates a synthetic immutable receipt linked to a clean object, restores the database first, detects the missing object, resumes and verifies the object bytes and metadata. The procedure requires a write freeze and a private target until verification finishes. Offsite encrypted storage, retention, credential recovery and full-volume RPO/RTO remain institutional acceptance items.

For repeatable operator checks, run the following from the repository root with the Desktop services running:

| Command | Evidence |
| --- | --- |
| `pnpm test:regression` | TypeScript, ESLint, builds, both migration ledgers, service probes and authenticated integration scenarios |
| `pnpm test:phase4` | Edge IDE, submitted source preview, workspace lifecycle, isolation and cleanup |
| `pnpm test:classroom-http` / `pnpm test:classroom` | Dedicated test database, synthetic users, HTTP measurements and paired workspace/grading requests. The second command raises capacity to two for its test process only. Successful measurements are stored under `.turbo/classroom-*.json`. |
| `node scripts/check-accessibility.mjs` | Signed-out Edge accessibility tree, keyboard focus, sign-in contrast and 390-pixel layout in light and dark themes |
| `node apps/api/test/recovery-drill.mjs` | Paired PostgreSQL and MinIO restore, missing-object detection, repeatable recovery and scoped cleanup |
| `./scripts/desktop-health.ps1 -TestDatabase` | Readiness, database connections, grading age, artifact states, due unread notifications, Redis, scanner and container CPU/memory |
| `./scripts/scan-desktop-images.ps1` | Six local runtime images. Exits unsuccessfully if any scan fails or any critical/high finding remains. Full reports are stored under `.turbo/release-image-scan/`. |

See [operations](operations.md) for recovery commands and incident response. Maintain the one-workspace Desktop default. Establish a class-size target only after a sustained mixed workload on the proposed institutional hardware, with explicit latency and failure budgets and evidence of clean recovery under pressure.

## Measurements on December 5, 2026

Docker reported eight CPUs and 4,035,731,456 bytes of memory. Image scanning, builds and other checks shared the host during parts of this exercise. These small samples include local contention.

| Measurement | Observed |
| --- | --- |
| Two student logins | 930 ms and 2,855 ms. The test server exercised real password hashing and session creation. Its injected rate limiter allows logins; classroom NAT and production rate limits require a separate ingress run. |
| Twelve overview requests and one faculty review | 382–2,411 ms for overview and 1,540 ms for the review queue. Seven connections were observed in the test database. |
| Two simultaneous 256 KiB student uploads | 3,232 and 3,953 ms through finalization; 12,425 and 12,426 ms to observed CLEAN state, including polling. No failed actions in the successful sample. |
| Two simultaneous IDE requests | Both authorized students reached RUNNING, after 26,718 and 29,116 ms. Both saved snapshots received a passing automatic grade. Simultaneously queued runs waited 663 and 4,725 ms for the single grading worker. The workload completed in 41,974 ms with zero client retries. An earlier run encountered admission conflicts. Admission now serializes its short database section before creating a workspace. Docker provisioning remains outside the transaction. |
| Object storage | Two simultaneous 1 MiB objects in a disposable bucket yielded 2.32 MiB/s writing and 6.22 MiB/s reading with byte comparison. |
| Redis and service resources | A separate 78-ping Redis sample averaged 1.05 ms, maximum 19 ms. One Docker sample showed ClamAV 541.9 MiB, PostgreSQL 70.93 MiB, MinIO 123.1 MiB and Redis 8.45 MiB. CPU at that instant was 0.01%, 1.14%, 0.07% and 0.85% respectively. These are snapshots rather than peak measurements. |
| Paired recovery | Two receipt-to-manifest rehearsals took 177,238 ms and 33,118 ms from new service provisioning through verification of the nine-migration database, object metadata and content hash. Each used a 4,097-byte synthetic submission. Institutional recovery times require a separate full-volume rehearsal. |
| Keyboard and visual accessibility | Edge exposed sign-in labels to its accessibility tree in both themes, followed email → password → sign in by keyboard, and fit the 390-pixel viewport. The sign-in button contrast was 9.92:1 dark and 9.35:1 light. The confirmation dialog exposes its action description and restores focus after Escape. No human screen-reader session or comprehensive WCAG audit was performed. |

The concurrent upload probe initially exposed a real serialization failure at commit that Prisma presented as a driver-adapter error. The application now recognizes both serialization-error representations. Operations safe to repeat can retry a confirmed rollback up to three times. Per-attempt callbacks run only after commit. Role scope, upload quotas and immutable receipt checks remain in the transaction.

During an IDE workflow, the student container sampled at 89.29% CPU and 276.8 MiB of its 768 MiB limit. Its gateway sampled at 0% CPU and 9.94 MiB of its 48 MiB limit. A browser workflow under heavy host load also timed out opening the editor, and one dashboard read exceeded its transaction deadline. Keep maintenance scans outside teaching hours. The login limiter allows 30 attempts per source IP per five minutes; a shared school NAT or a reverse proxy that collapses source addresses can exhaust that allowance. The two-account benchmark cannot establish support for an entire class arriving together.

The package registry reported zero critical/high and three moderate advisories across 531 dependencies. The installed MinIO SDK 8.0.7 is the latest version returned by the registry and requires stream-json ^1.8.0. The application does not use the affected bucket-notification listener. Keep these advisories open and retest when a compatible SDK is available. A traced integration run reproduced the concurrent-query warning in pg 8.23.1 through PgTransaction.performIO in Prisma adapter 7.10.1 and the Prisma interpreter. The registry returned those same versions as latest. Retain the lockfile and test against pg 9 before any upgrade; suppressing the warning would obscure that compatibility risk.

## Image remediation and release gates

Trivy 0.69.3 scanned local image archives against vulnerability data updated December 5 at 13:13 UTC. Counts below are scanner findings across packages. A finding can occur in more than one package. Image ID prefixes identify the installed builds. Trivy warned that its OS end-of-life list did not include Alpine 3.24. Repeat scans with a current supported scanner before promotion. Local JSON reports are in the Desktop scan directory named above.

| Installed image | Image ID prefix | Critical | High |
| --- | --- | ---: | ---: |
| PostgreSQL 16 | a3c40a6a77a9 | 1 | 39 |
| Redis 7 | bb8953020f65 | 0 | 7 |
| MinIO server | 38f7d10c6719 | 6 | 54 |
| ClamAV scanner | e746a0e61178 | 0 | 7 |
| Workspace gateway before update | 7fa4afbd9aa4 | 0 | 13 |
| Workspace gateway after verified update | ca427bec835c | 0 | 0 |
| Shared Theia workspace and grading image | 384979106a9b | 27 | 489 |

The complete Theia scan covered Debian packages (24 critical, 449 high), Node packages (3 critical, 36 high) and Java archives (4 high). After two incomplete mirror downloads, the Java index was retrieved from the official GitHub Container Registry and verified against SHA-256 `1121f8720674d856403f215009e9a5e04d18c47a92231572c88facb034282c02`. Across the six installed runtime images after gateway promotion, Trivy reported 34 critical and 596 high findings. Keep the institutional release gate closed. The package-registry audit covers a different dependency set.

The gateway candidate applied the distribution's available package fixes. Re-scanning its 71 Alpine packages returned zero findings. Two candidate browser runs timed out opening the editor during heavy maintenance activity. Both IDE scenarios then passed in an isolated run in 248 seconds. The candidate configuration and layers were matched to the scan before promoting the tested manifest a65eb716a0f1 to the Desktop gateway tag. The previous manifest is available as `campuslab-desktop-gateway:rollback-d5b239e072f1`. This promotion touched no database or object-storage service.

After scanning, both API readiness paths returned HTTP 200, Redis returned PONG, ClamAV reported 1.4.7 with signatures 28200 and no grading job remained queued or running in the test database. One readiness request had failed at the transport layer during scanning. The final operator check passed. Docker returned no labeled workspace containers, workspace volumes, grading containers, recovery containers, probes or temporary scanners. The test database contained zero workspace rows awaiting cleanup.

The MinIO server image contains critical findings against the server itself, including CVE-2026-33322 and CVE-2026-33419, as well as affected bundled libraries. The scanner identified no fixed community module version for those two findings. Updating the JavaScript SDK or the Alpine base alone cannot clear them. Upstream archived the community repository and directs users of the affected OIDC implementation to a patched AIStor release. This Desktop setup does not configure MinIO OIDC. Institutional release requires an approved, maintained MinIO distribution or independently supported backports, followed by a fresh scan and storage/recovery tests. [Upstream repository](https://github.com/minio/minio) and [vendor advisory](https://github.com/minio/minio/security/advisories/GHSA-5cx5-wh4m-82fh).

For PostgreSQL, review both operating-system packages and the embedded Go runtime in gosu. For Redis, the scanner and the gateway, rebuild candidate images with fixed distribution packages. For Theia, verify the editor, extensions, native toolchains and workspace isolation against the replacement image digest. Stage candidate images under separate tags until the image gate passes. Application services run directly on Node on this Desktop, so their npm dependency audit is separate from the six runtime image scans.

## Conditions for institutional sign-off

| Responsible group | Evidence required to lift the hold |
| --- | --- |
| Platform and security | Identify a supported MinIO patch source; rescan the exact release image digests and close critical/high findings. Retest uploads, restoration, workspace isolation and grading against the replacements. |
| Campus IT | Exercise TLS, trusted proxy addressing, workspace-host routing, least-privilege service credentials, key rotation and access-controlled monitoring on the proposed infrastructure. |
| Teaching and operations | Repeat sustained login, upload, dashboard, workspace and grading workloads at the intended class size, including a worker restart and cleanup. Agree on an acceptable waiting time and failure budget before increasing capacity. |
| Backup operators | Demonstrate an offsite restore of representative data volume, bucket configuration, secrets and application access within the institution's chosen RPO/RTO. |
| Accessibility reviewers | Complete a real screen-reader walkthrough of the student, faculty and Theia workflows and test focus and contrast across the authenticated application with institutional assistive technology. |
