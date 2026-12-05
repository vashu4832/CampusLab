# HTTP authorization inventory

The 58 entries below are the HTTP route registrations in the Desktop API at this review. The table names the outer permission or workflow guard. Institution handlers also apply record-level checks. A membership-only entry can return different projections for students, faculty and administrators. Socket.IO session events and the nginx workspace gateway have separate authorization paths covered in the [release assessment](../release-readiness.md).

| Method | Route | Outer check | Source |
| --- | --- | --- | --- |
| GET | `/api/health` | Public liveness/readiness | [app.ts](../../apps/api/src/app.ts) |
| GET | `/api/ready` | Public liveness/readiness | [app.ts](../../apps/api/src/app.ts) |
| POST | `/api/auth/login` | Authentication workflow; origin and mutation header | [modules/auth.ts](../../apps/api/src/modules/auth.ts) |
| POST | `/api/auth/refresh` | Authentication workflow; origin and mutation header | [modules/auth.ts](../../apps/api/src/modules/auth.ts) |
| POST | `/api/auth/logout` | Authentication workflow; origin and mutation header | [modules/auth.ts](../../apps/api/src/modules/auth.ts) |
| GET | `/api/me` | Verified active session | [modules/auth.ts](../../apps/api/src/modules/auth.ts) |
| GET | `/api/institutions/:institutionId/units` | Membership plus handler scope | [modules/academics.ts](../../apps/api/src/modules/academics.ts) |
| GET | `/api/institutions/:institutionId/units/:id` | Membership plus handler scope | [modules/academics.ts](../../apps/api/src/modules/academics.ts) |
| POST | `/api/institutions/:institutionId/units` | academic.manage | [modules/academics.ts](../../apps/api/src/modules/academics.ts) |
| PATCH | `/api/institutions/:institutionId/units/:id` | academic.manage | [modules/academics.ts](../../apps/api/src/modules/academics.ts) |
| GET | `/api/institutions/:institutionId/members` | user.manage | [modules/academics.ts](../../apps/api/src/modules/academics.ts) |
| POST | `/api/institutions/:institutionId/members` | user.manage | [modules/academics.ts](../../apps/api/src/modules/academics.ts) |
| POST | `/api/institutions/:institutionId/members/import` | user.manage | [modules/academics.ts](../../apps/api/src/modules/academics.ts) |
| PATCH | `/api/institutions/:institutionId/settings` | academic.manage | [modules/academics.ts](../../apps/api/src/modules/academics.ts) |
| PATCH | `/api/institutions/:institutionId/members/:id` | user.manage | [modules/academics.ts](../../apps/api/src/modules/academics.ts) |
| GET | `/api/institutions/:institutionId/assignments` | academic.manage | [modules/academics.ts](../../apps/api/src/modules/academics.ts) |
| POST | `/api/institutions/:institutionId/assignments` | academic.manage | [modules/academics.ts](../../apps/api/src/modules/academics.ts) |
| DELETE | `/api/institutions/:institutionId/assignments/:member/:subject` | academic.manage | [modules/academics.ts](../../apps/api/src/modules/academics.ts) |
| GET | `/api/institutions/:institutionId/audit` | audit.view | [modules/academics.ts](../../apps/api/src/modules/academics.ts) |
| GET | `/api/institutions/:institutionId/drafts` | practical.manage | [modules/practicals/routes.ts](../../apps/api/src/modules/practicals/routes.ts) |
| POST | `/api/institutions/:institutionId/drafts` | practical.manage | [modules/practicals/routes.ts](../../apps/api/src/modules/practicals/routes.ts) |
| PATCH | `/api/institutions/:institutionId/drafts/:key` | practical.manage | [modules/practicals/routes.ts](../../apps/api/src/modules/practicals/routes.ts) |
| POST | `/api/institutions/:institutionId/drafts/:key/publish` | practical.manage | [modules/practicals/routes.ts](../../apps/api/src/modules/practicals/routes.ts) |
| GET | `/api/institutions/:institutionId/practicals` | Membership plus handler scope | [modules/practicals/routes.ts](../../apps/api/src/modules/practicals/routes.ts) |
| GET | `/api/institutions/:institutionId/practicals/:key/uploads` | submission.create | [modules/practicals/uploads.ts](../../apps/api/src/modules/practicals/uploads.ts) |
| POST | `/api/institutions/:institutionId/practicals/:key/uploads` | submission.create | [modules/practicals/uploads.ts](../../apps/api/src/modules/practicals/uploads.ts) |
| POST | `/api/institutions/:institutionId/practicals/:key/uploads/:file/finalize` | submission.create | [modules/practicals/uploads.ts](../../apps/api/src/modules/practicals/uploads.ts) |
| DELETE | `/api/institutions/:institutionId/practicals/:key/uploads/:file` | submission.create | [modules/practicals/uploads.ts](../../apps/api/src/modules/practicals/uploads.ts) |
| GET | `/api/institutions/:institutionId/practicals/:key/attempts` | Membership plus handler scope | [modules/practicals/uploads.ts](../../apps/api/src/modules/practicals/uploads.ts) |
| POST | `/api/institutions/:institutionId/practicals/:key/attempts` | submission.create | [modules/practicals/uploads.ts](../../apps/api/src/modules/practicals/uploads.ts) |
| POST | `/api/institutions/:institutionId/practicals/:key/evidence/:file/download` | Membership plus handler scope | [modules/practicals/uploads.ts](../../apps/api/src/modules/practicals/uploads.ts) |
| POST | `/api/institutions/:institutionId/practicals/:key/attempts/:attempt/workspace` | Membership plus handler scope | [modules/practicals/uploads.ts](../../apps/api/src/modules/practicals/uploads.ts) |
| GET | `/api/institutions/:institutionId/sessions` | Membership plus handler scope | [modules/sessions.ts](../../apps/api/src/modules/sessions.ts) |
| GET | `/api/institutions/:institutionId/session-notices` | Membership plus handler scope | [modules/sessions.ts](../../apps/api/src/modules/sessions.ts) |
| POST | `/api/institutions/:institutionId/sessions` | session.manage | [modules/sessions.ts](../../apps/api/src/modules/sessions.ts) |
| POST | `/api/institutions/:institutionId/sessions/:key/state` | session.manage | [modules/sessions.ts](../../apps/api/src/modules/sessions.ts) |
| POST | `/api/institutions/:institutionId/sessions/:key/join` | session.join | [modules/sessions.ts](../../apps/api/src/modules/sessions.ts) |
| GET | `/api/institutions/:institutionId/sessions/:key/roster` | attendance.mark | [modules/sessions.ts](../../apps/api/src/modules/sessions.ts) |
| POST | `/api/institutions/:institutionId/sessions/:key/attendance` | attendance.mark | [modules/sessions.ts](../../apps/api/src/modules/sessions.ts) |
| GET | `/api/institutions/:institutionId/subjects/:subject/rubrics` | submission.review | [modules/grading.ts](../../apps/api/src/modules/grading.ts) |
| POST | `/api/institutions/:institutionId/subjects/:subject/rubrics` | submission.review | [modules/grading.ts](../../apps/api/src/modules/grading.ts) |
| PATCH | `/api/institutions/:institutionId/rubrics/:key` | submission.review | [modules/grading.ts](../../apps/api/src/modules/grading.ts) |
| GET | `/api/institutions/:institutionId/practicals/:key/attempts/:attempt/grades` | Membership plus handler scope | [modules/grading.ts](../../apps/api/src/modules/grading.ts) |
| POST | `/api/institutions/:institutionId/practicals/:key/attempts/:attempt/grades` | submission.review | [modules/grading.ts](../../apps/api/src/modules/grading.ts) |
| GET | `/api/institutions/:institutionId/teaching-batches` | submission.review | [modules/review-queue.ts](../../apps/api/src/modules/review-queue.ts) |
| GET | `/api/institutions/:institutionId/review-queue` | submission.review | [modules/review-queue.ts](../../apps/api/src/modules/review-queue.ts) |
| GET | `/api/institutions/:institutionId/notifications` | Membership plus handler scope | [modules/insights.ts](../../apps/api/src/modules/insights.ts) |
| PATCH | `/api/institutions/:institutionId/notifications/:id` | Membership plus handler scope | [modules/insights.ts](../../apps/api/src/modules/insights.ts) |
| POST | `/api/institutions/:institutionId/announcements` | academic.manage | [modules/insights.ts](../../apps/api/src/modules/insights.ts) |
| GET | `/api/institutions/:institutionId/overview` | Membership plus handler scope | [modules/insights.ts](../../apps/api/src/modules/insights.ts) |
| POST | `/api/institutions/:institutionId/practicals/:key/test-plans` | submission.review | [modules/evaluation-runs.ts](../../apps/api/src/modules/evaluation-runs.ts) |
| GET | `/api/institutions/:institutionId/practicals/:key/test-plans` | submission.review | [modules/evaluation-runs.ts](../../apps/api/src/modules/evaluation-runs.ts) |
| POST | `/api/institutions/:institutionId/practicals/:key/attempts/:attempt/runs` | submission.review | [modules/evaluation-runs.ts](../../apps/api/src/modules/evaluation-runs.ts) |
| GET | `/api/institutions/:institutionId/practicals/:key/attempts/:attempt/runs` | Membership plus handler scope | [modules/evaluation-runs.ts](../../apps/api/src/modules/evaluation-runs.ts) |
| GET | `/api/institutions/:institutionId/sessions/:session/workspaces` | Membership plus handler scope | [modules/workspaces/routes.ts](../../apps/api/src/modules/workspaces/routes.ts) |
| POST | `/api/institutions/:institutionId/sessions/:session/workspaces` | workspace.use | [modules/workspaces/routes.ts](../../apps/api/src/modules/workspaces/routes.ts) |
| POST | `/api/institutions/:institutionId/workspaces/:key/:action` | workspace.use | [modules/workspaces/routes.ts](../../apps/api/src/modules/workspaces/routes.ts) |
| ALL | `/internal/workspaces/:key/:action` | Gateway action-specific ticket or workspace grant | [modules/workspaces/access.ts](../../apps/api/src/modules/workspaces/access.ts) |
