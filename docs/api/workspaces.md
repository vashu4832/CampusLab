# Workspace API

Use the authenticated institution prefix `/api/institutions/:institutionId`. Mutation requests use the same origin and CSRF headers as practical sessions.

| Method | Path | Result |
| --- | --- | --- |
| GET | `/sessions/:session/workspaces` | Student's workspace history or assigned faculty's session monitor |
| POST | `/sessions/:session/workspaces` | Queue a workspace from the published assignment template or return the existing active workspace |
| POST | `/workspaces/:id/launch` | Issue a single-use ticket for the originating student login, valid for 60 seconds |
| POST | `/workspaces/:id/suspend` | Queue a pause, invalidate the grant and preserve project files |
| POST | `/workspaces/:id/resume` | Resume a suspended workspace during a live session |
| POST | `/workspaces/:id/terminate` | Queue removal of the private gateway, container and socket volume |
| POST | `/workspaces/:id/submit` | Accept a request UUID and array of clean evidence IDs and queue snapshot submission |
| POST | `/practicals/:assignment/attempts/:attempt/workspace` | Return a short-lived private snapshot download URL for the student or assigned reviewer |

Poll session workspace history for state, pending commands, expiry and errors. A failed submission leaves the project open for correction. Files written in the IDE are included only after saving them to /home/project. A successful submission creates one immutable receipt, then schedules cleanup. Faculty monitoring exposes state and student names. Opening a workspace requires the student login that created it.
