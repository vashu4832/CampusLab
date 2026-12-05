# CampusLab

CampusLab brings engineering practicals, submissions and evaluation into a shared institutional workflow. The local portal supports institution accounts, academic administration, teaching assignments and student enrollment.

## Set up CampusLab locally

These steps use Windows PowerShell and Docker Desktop with Linux containers. Docker runs PostgreSQL, Redis, MinIO, ClamAV and the browser workspaces. Node.js runs the portal, API and workers on your machine.

### 1. Install the tools and clone the repository

Install Git, Node.js **24.16 or later in the 24.x line**, and Docker Desktop with Docker Compose. Start or resume Docker Desktop. Open PowerShell in the folder where you want to keep the project and run:

```powershell
git clone https://github.com/vashu4832/CampusLab.git
cd CampusLab
npm install --global pnpm@10.34.9
node --version
pnpm --version
docker version
docker compose version
```

Check that pnpm reports `10.34.9` and that `docker version` shows a **Server** section. Run the remaining commands from the cloned repository root.

### 2. Configure the environment and install dependencies

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
node scripts/init-auth.mjs
pnpm install --frozen-lockfile
pnpm db:generate
```

The initialization script generates signing secrets in your local `.env`. Keep that file private and reuse it between starts. The example credentials are for local development. If you choose a different PostgreSQL password on first setup, update both `POSTGRES_PASSWORD` and `DATABASE_URL`.

### 3. Start the services and prepare the browser IDE

```powershell
docker compose -p campuslab-desktop up -d --wait
pnpm db:migrate
docker build -t campuslab-desktop-theia:1 infrastructure/workspace-images/theia
docker build -t campuslab-desktop-gateway:1 infrastructure/docker/workspace-gateway
```

Allow time and internet access for the first image builds and ClamAV signature download. The two tagged images enable the browser IDE and isolated grading. Docker reuses them on subsequent starts.

### 4. Create the first administrator

Run this once for your institution. Choose a unique slug of 2–64 lowercase letters, digits or hyphens, such as `engineering-lab`. Remember the email and password for sign-in. The password prompt hides what you type.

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

You should see `Institution and administrator membership created.`

### 5. Start CampusLab and sign in

```powershell
pnpm dev
```

Leave this terminal running. Open the [local portal](http://127.0.0.1:15173) and sign in with the administrator account from step 4. Use **Structure**, **People** and **Assignments** to configure the institution. For role scopes and CSV import, see [authentication and institution context](docs/api/authentication.md).

Open [service status](http://127.0.0.1:15173/status) or the [API readiness endpoint](http://127.0.0.1:14000/api/ready). A ready API returns `{"status":"ready"}` after checking the migrated PostgreSQL database, Redis and MinIO. To try the IDE with a student account, follow the [faculty and student workspace walkthrough](docs/security/workspace-isolation.md).

### Stop and restart

Press **Ctrl+C** in the terminal running `pnpm dev`. Run `docker compose -p campuslab-desktop stop` to stop the supporting services while retaining local data. Next time, start Docker Desktop, open PowerShell in the same clone, and run:

```powershell
docker compose -p campuslab-desktop up -d --wait
pnpm dev
```

## Verification

Run `pnpm typecheck`, `pnpm lint`, `pnpm test` and `pnpm build`. The health tests exercise real HTTP requests with injected successful and failing dependency checks. For a live integration check, start the services, apply the migration and request `/api/ready`. HTTP 200 requires an authenticated PostgreSQL query against the migrated table, a Redis ping and an authenticated MinIO bucket listing.

With the workers running, use `node --env-file=.env packages/worker-runtime/check-workers.mjs` to send and verify a ping job on each Desktop queue. Use `node --env-file=.env apps/api/test/check-storage.mjs` to create a unique temporary bucket, upload and read back a probe, and remove it. The first startup builds MinIO from its pinned release and can take several minutes.

For the full local regression, keep `pnpm dev` running and open a second terminal in the clone. The browser tests use Microsoft Edge on Windows. Create the dedicated test database once, then build the portal and initialize the test database before running the combined suite. The combined suite checks both migration ledgers before it runs its own browser tests.

```powershell
docker compose -p campuslab-desktop exec -T postgres createdb -U campuslab campuslab_phase1_test
pnpm build
pnpm test:phase1
pnpm test:regression
pnpm test:phase4
```

On repeat runs, skip `createdb` if the test database already exists. The suites create fixtures in `campuslab_phase1_test`. The Phase 4 suite also provisions real IDE containers. On Linux the browser tests use Playwright Chromium, installable with `pnpm exec playwright install --with-deps chromium`.

### Troubleshooting startup

| Symptom | What to check |
| --- | --- |
| Docker cannot connect to its engine | Start or resume Docker Desktop, select Linux containers and retry `docker version`. |
| A port is already in use | Check for an existing CampusLab instance. The defaults are 15173 (web), 14000 (API), 15432 (PostgreSQL), 16379 (Redis), 19000 (MinIO) and 13310 (ClamAV). The regression suite expects the default ports. |
| Readiness fails or uploads wait for inspection | Run `docker compose -p campuslab-desktop ps` and check `docker compose -p campuslab-desktop logs --tail 50`. Confirm migrations finished and the `pnpm dev` terminal is running. For uploads, allow ClamAV to finish loading signatures. |
| An IDE fails to start | Confirm both image builds in step 3 succeeded. The gateway requires Docker Desktop's `host.docker.internal` and a browser that resolves wildcard localhost names. |

## Practical submissions

Faculty can save a practical draft, select its execution mode, and publish a revision to an assigned subject. For a file-upload practical, students upload evidence, wait for inspection, and submit a permanent receipt. Faculty review the submitted files from the same practical. See [practical endpoints and policies](docs/api/practicals.md) and [file inspection](docs/security/file-upload-security.md).

The Desktop Compose project includes ClamAV on loopback port 13310. On first startup, allow the signature database to load. The workspace development command starts the artifact scan worker. If an older development session is already running, start the additional process with `pnpm --filter @campuslab/api scan`. Run `pnpm test:phase2` after building the web client and starting the test services.

## Sessions and attendance

Faculty schedule a published assignment from Lab sessions, start it during its scheduled window, and monitor the roster. Students can join a live session and see their own attendance. Faculty corrections require a reason. The portal receives socket invalidations and polls the API as a fallback. See [session endpoints](docs/api/sessions.md).

## Structure

The Express API and React client reside in apps/api and apps/web. The artifact scanner processes real scan jobs. The workspace, evaluation and notification worker entry points retain their foundation queues. PostgreSQL owns academic records and migration history is under prisma/migrations.

See [development progress](docs/progress.md) for verification status.

## Phase 4 browser IDE

See [browser workspace setup and limits](docs/security/workspace-isolation.md) for supported templates, workspace expiration and the Edge acceptance check.

## Evaluation, dashboards and notifications

The Desktop portal now includes subject-scoped rubric editing, manual grade publication and opt-in isolated grading of submitted workspaces. Students can upload any file type up to 10 MiB per file. The dashboard and notification inbox use institution data and current subject grants. See [grading APIs and execution](docs/api/evaluations.md), [analytics and notifications](docs/architecture/analytics-and-notifications.md), and [Desktop operations](docs/operations.md).

For an existing Desktop installation, run pnpm install --frozen-lockfile, pnpm db:generate and pnpm db:migrate. Restart the Desktop dev process to load the updated worker entry points. The evaluation worker reuses the existing campuslab-desktop-theia:1 image. Run the real grading checks with pnpm --filter @campuslab/evaluation-worker exec node --import tsx check-runtimes.mjs.
