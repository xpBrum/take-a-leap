# Take a Leap API — development setup

This API is an initial server-side security foundation. It is **not yet the replacement for the current HTML application's local data layer** and must not be treated as production-ready.

## Runtime

- Node.js 20 or newer
- PostgreSQL connection to the Neon `development` branch
- Neon Managed Auth on the same Neon branch
- HTTPS reverse proxy / application host

Install dependencies:

```bash
npm install
```

Set the following variables in the API host's encrypted environment settings (or locally in an ignored `.env` file):

| Variable | Meaning |
|---|---|
| `PORT` | HTTP port; defaults to 8788 |
| `APP_ORIGIN` | Exact browser origin, e.g. `https://xpbrum.github.io` |
| `DATABASE_URL` | Neon development connection string; server-side only |
| `NEON_AUTH_ISSUER` | Exact issuer expected in Neon Auth access tokens; development branch URL is prefilled in `.env.api.example` |
| `NEON_AUTH_JWKS_URL` | JWKS URL returned by Neon Auth for the development branch; prefilled in `.env.api.example` |

Never place `DATABASE_URL`, database passwords, or private credentials in frontend files or GitHub Pages.

Start:

```bash
npm run api
```

## Current endpoints

- `GET /health`: liveness only; does not prove database or auth readiness.
- `GET /api/me`: validates a Neon Auth bearer token and returns/creates a basic application profile. New profiles receive the least-privileged `student` role.
- `GET /api/students`: administrator/teacher only.
- `GET /api/students/:uuid`: administrator/teacher, or the student linked to that exact record.
- `GET /api/lessons`: staff can list content; students receive only published lessons assigned to their linked student record.
- `GET /api/activities`: staff can list content; students receive only published activities assigned to their linked student record.
- `GET /api/lesson-assignments` and `GET /api/activity-assignments`: students receive only their own assignments; staff can list all or filter with `?studentId=<uuid>`.

The API verifies JWT signatures using Neon Auth JWKS and checks the issuer. It does not trust a role or user ID supplied by the browser.

## Provisioning the first administrator

Do not expose a public role-upgrade endpoint. After a trusted account has completed email verification, obtain its exact Neon Auth user ID from the trusted administrative process and assign the role directly in the development database:

```sql
INSERT INTO app.profiles (user_id, role, display_name)
VALUES ('EXACT_NEON_AUTH_USER_ID', 'admin', 'Platform administrator')
ON CONFLICT (user_id)
DO UPDATE SET role = 'admin', updated_at = now();
```

Do not use an email address as `user_id`; it must be the immutable user ID from the verified auth identity.

## Important gaps before production

1. The existing HTML still authenticates against hard-coded demo users, writes passwords to browser-side data, and uses localStorage/sessionStorage. Its login and data layer have not yet been switched to this API.
2. The current endpoints are read-only. Student creation, profile linking, assignment creation, submissions, progress updates, scheduling, financial data, audit events, and WhatsApp workflows still need write routes and explicit authorization rules.
3. The first administrator must be provisioned out-of-band; no self-service role escalation exists.
4. The current Neon Auth email sender is shared. Configure custom SMTP before production use.
5. Neon Managed Auth does not currently provide MFA. If MFA is mandatory, select and validate an alternative auth architecture before release.
6. The API has not yet been deployed or tested end-to-end against the browser and a hosted environment.

## Development-only database migration

The initial schemas are in `db/migrations/0001_identity_profiles.sql` and `db/migrations/0002_learning_content.sql`; both have been applied to the Neon `development` branch only. Production has not been changed.
