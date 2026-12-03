# Desktop browser workspaces

A faculty member publishes a browser or hybrid practical with a runtime and starts its lab session. An enrolled student selects the assignment and session, chooses **Create workspace**, then **Get IDE access** and **Open Theia IDE**. The starter file and its README appear under /home/project. Save edits before returning to the portal to submit. A hybrid submission also requires clean file evidence. Faculty can monitor workspace status in the assigned practical and download submitted snapshots.

## Desktop setup

From the Desktop repository, with its PostgreSQL, Redis and MinIO services running, execute:

```powershell
docker build -t campuslab-desktop-theia:1 infrastructure/workspace-images/theia
docker build -t campuslab-desktop-gateway:1 infrastructure/docker/workspace-gateway
pnpm db:generate
pnpm db:migrate
pnpm dev
```

The host manager requires Docker Desktop with Linux containers. The browser must resolve wildcard localhost to loopback. The trusted gateway reaches the loopback CampusLab API via Docker Desktop's host.docker.internal. A new random loopback port and a UUID hostname are assigned per workspace.

## Limits and lifetime

The pilot admits one active workspace by default (WORKSPACE_CAPACITY). The earliest of session end, assignment deadline and two hours determines expiry. Suspension preserves the running container and its project files. Termination, expiry or host/container loss discards the temporary project. Submitted files are retained as an immutable private MinIO snapshot and linked to the attempt. The snapshot accepts at most 512 entries, 2 MiB per file and 8 MiB total. Snapshot JSON contains relative paths and base64 file contents.

The IDE uses an unprivileged user, a read-only image, dropped capabilities, no network interface beyond loopback and Docker's default seccomp profile. Limits are 1 CPU, 768 MiB memory, 160 processes, 64 MiB project storage and 128 MiB scratch space. The only shared mount is the workspace-specific socket volume paired with its gateway. The gateway checks the workspace grant, browser origin, login, enrollment, session and expiry. CampusLab credentials are stripped before forwarding requests into Theia.

## Verification

Run `node apps/workspace-manager/check-template.mjs` for isolated C, C++, Java, Python, SQLite, PHP and HTML starter execution. Run `pnpm test:phase4` for the Edge and Docker integration journey against the dedicated Desktop test database. Run `pnpm test:regression` for the preceding phases and both migration ledgers.
