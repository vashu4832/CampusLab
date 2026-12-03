# CampusLab

CampusLab brings engineering practicals, submissions and evaluation into a shared institutional workflow. The local portal supports institution accounts, academic administration, teaching assignments and student enrollment.

## Local development

Use Node 24.16 or later in the 24.x line, pnpm 10.34.9 and Docker Desktop with Linux containers. Run the following in the repository root using PowerShell.

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
node scripts/init-auth.mjs
pnpm install
pnpm db:generate
docker compose -p campuslab-desktop up -d --wait
pnpm db:migrate
pnpm dev
```

Open http://127.0.0.1:15173 for the portal or /status for service status. The API listens on loopback port 14000. PostgreSQL, Redis and MinIO use loopback ports 15432, 16379 and 19000 respectively. The example infrastructure credentials are for local development. Match DATABASE_URL to POSTGRES_PASSWORD if changing it. Vite proxies /api to API_PORT.

## First administrator

Run the following from the Desktop repository in PowerShell. Enter the real institution details and the administrator's verified email. The password prompt hides the typed password.

```powershell
$env:INSTITUTION_NAME = Read-Host 'Institution name'
$env:INSTITUTION_SLUG = Read-Host 'Unique institution slug'
$env:ADMIN_NAME = Read-Host 'Administrator name'
$env:BOOTSTRAP_EMAIL = Read-Host 'Administrator email'
$secret = Read-Host 'Initial password (12 characters minimum, 72 bytes maximum)' -AsSecureString
try {
  $env:BOOTSTRAP_PASSWORD = [Net.NetworkCredential]::new('', $secret).Password
  pnpm institution:create
} finally {
  Remove-Item Env:BOOTSTRAP_PASSWORD -ErrorAction SilentlyContinue
  $secret.Dispose()
}
```

Sign in and use Structure, People and Assignments to configure the institution. Memberships, CSV format, role scopes and API endpoints are documented in [authentication and institution context](docs/api/authentication.md).

## Verification

Run `pnpm typecheck`, `pnpm lint`, `pnpm test` and `pnpm build`. The health tests exercise real HTTP requests with injected successful and failing dependency checks. For a live integration check, start the services, apply the migration and request `/api/ready`. HTTP 200 requires an authenticated PostgreSQL query against the migrated table, a Redis ping and an authenticated MinIO bucket listing.

With the workers running, use `node --env-file=.env packages/worker-runtime/check-workers.mjs` to send and verify a ping job on each Desktop queue. Use `node --env-file=.env apps/api/test/check-storage.mjs` to create a unique temporary bucket, upload and read back a probe, and remove it. The first startup builds MinIO from its pinned release and can take several minutes.

For Phase 1 acceptance tests, create the isolated database once with `docker compose -p campuslab-desktop exec -T postgres createdb -U campuslab campuslab_phase1_test`. Run `pnpm build` and `pnpm test:phase1`. The suite applies migrations only to the named test database, creates uniquely named fixtures, and exercises the built portal in Edge on Windows or Playwright Chromium on Linux. On Linux install Chromium with `pnpm exec playwright install --with-deps chromium`.

## Practical submissions

Faculty can save a practical draft, select its execution mode, and publish a revision to an assigned subject. For a file-upload practical, students upload evidence, wait for inspection, and submit a permanent receipt. Faculty review the submitted files from the same practical. See [practical endpoints and policies](docs/api/practicals.md) and [file inspection](docs/security/file-upload-security.md).

The Desktop Compose project includes ClamAV on loopback port 13310. On first startup, allow the signature database to load. The workspace development command starts the artifact scan worker. If an older development session is already running, start the additional process with `pnpm --filter @campuslab/api scan`. Run `pnpm test:phase2` after building the web client and starting the test services.

## Sessions and attendance

Faculty schedule a published assignment from Lab sessions, start it during its scheduled window, and monitor the roster. Students can join a live session and see their own attendance. Faculty corrections require a reason. The portal receives socket invalidations and polls the API as a fallback. See [session endpoints](docs/api/sessions.md).

## Structure

The Express API and React client reside in apps/api and apps/web. The artifact scanner processes real scan jobs. The workspace, evaluation and notification worker entry points retain their foundation queues. PostgreSQL owns academic records and migration history is under prisma/migrations.

See [development progress](docs/progress.md) for verification status.

## Phase 4 browser IDE

Build the two Desktop workspace images before starting the workspace manager. See [Browser workspace setup and limits](docs/security/workspace-isolation.md) for commands, supported templates and the Edge acceptance check.
