# Authentication and institution context

Operators create the first institution and administrator from the Desktop workspace. Generate independent signing secrets with `node scripts/init-auth.mjs`. Set the following process environment variables for the bootstrap command: INSTITUTION_NAME, INSTITUTION_SLUG, ADMIN_NAME, BOOTSTRAP_EMAIL and BOOTSTRAP_PASSWORD. Run `pnpm institution:create` and clear BOOTSTRAP_PASSWORD afterward. Bootstrap creates the institution and membership in a transaction. Adding another institution for an existing email preserves its password. The operator must own or verify the email identity before provisioning.

Administrators provision subsequent memberships from People. A new account requires a password of at least 12 characters and at most 72 UTF-8 bytes. Existing accounts keep their global identity and password. Roster imports accept name,email,role,password columns, up to 25 faculty or student rows, and commit as a single transaction. Deliver initial credentials privately.

The browser uses HttpOnly, SameSite=Strict cookies under /api. Production uses Secure cookies and requires HTTPS. Set FRONTEND_ORIGIN to the exact origin serving the portal. State changes require that Origin and the X-CampusLab header with value 1. Redis limits password attempts by IP and normalized email. Access and refresh JWTs use distinct secrets, token types and audiences. ACCESS_SECONDS defaults to 900 and REFRESH_SECONDS to 604800. Each login creates a session with a fixed absolute lifetime. Refresh compares and replaces the stored digest atomically. A replay revokes the session, including its access tokens. Concurrent refresh requests with the same token can trigger replay protection. Sign out clears both cookies and revokes the session.

## Endpoints

| Method | Path under /api | Use                                                             |
| ------ | --------------- | --------------------------------------------------------------- |
| POST   | /auth/login     | Email and password                                              |
| POST   | /auth/refresh   | Rotate cookies                                                  |
| POST   | /auth/logout    | Revoke current session                                          |
| GET    | /me             | Name, email, active memberships and applicable role permissions |

Tenant routes use /api/institutions/{institutionId}. Each operation reloads the active membership and database role permissions. Subject reads use a membership-specific assignment unless the role grants institution-wide academic visibility.

| Method     | Tenant route                    | Use                                             |
| ---------- | ------------------------------- | ----------------------------------------------- |
| GET, POST  | /units                          | List visible units or create a unit             |
| GET, PATCH | /units/{id}                     | Read a visible unit or update its name and code |
| PATCH      | /settings                       | Update institution name                         |
| GET, POST  | /members                        | List or provision memberships                   |
| PATCH      | /members/{id}                   | Change role or active status                    |
| POST       | /members/import                 | Import a roster from a JSON csv string          |
| GET, POST  | /assignments                    | List or grant subject access                    |
| DELETE     | /assignments/{member}/{subject} | Remove a teaching assignment or enrollment      |
| GET        | /audit                          | Latest 100 academic and membership changes      |
