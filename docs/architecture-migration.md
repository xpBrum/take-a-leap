# Take a Leap — migration architecture

Target: secure web application with a static frontend, server-side authorization, and Neon PostgreSQL.

## Proposed components

- **Frontend:** static application hosted on GitHub Pages after the public-release review.
- **Identity:** Neon Managed Auth (Better Auth), using the official `@neon/auth` client.
- **API:** a separately hosted Node.js API. The frontend must not connect directly to PostgreSQL.
- **Database:** Neon PostgreSQL. Keep the Neon Data API disabled; use a server-side database connection.
- **WhatsApp:** integrate through authenticated server endpoints and durable database-backed message/scheduling records.

Neon Managed Auth is already provisioned on the Neon `development` branch. Its trusted origin includes `https://xpbrum.github.io`, and email verification is required there. The Neon production branch must remain unchanged until the migration is tested and explicitly approved.

## Authorization model

The browser is untrusted. Hiding buttons or checking a role in JavaScript is not authorization.

Every API request must:
1. Validate the Neon Auth session/token server-side.
2. Resolve the authenticated user from the verified identity, never from a client-supplied user ID.
3. Load the user's application profile and role from the database.
4. Enforce role and record-level access for the requested operation.
5. Return only the minimum data required by that screen.

Initial roles to support:
- **Administrator/teacher:** manage the learning environment and authorized student records.
- **Student:** access only their own profile, assigned lessons/materials, own activities/submissions, permitted schedule, and their own progress.

Financial records, private notes, administrative settings, audit history, and WhatsApp administration must never be included in a student response.

## Data migration

The existing HTML keeps many collections in one browser-side object. Do not upload that object wholesale or expose it through a single endpoint.

Inventory and migrate each domain separately, including:
- users/profiles and student relationships;
- lessons, paths, materials, and activities;
- submissions, attempts, corrections, and progress;
- homework and notifications;
- schedule and classroom sessions;
- payments, expenses, reserves, and financial history;
- audit records;
- WhatsApp links, conversations, messages, and scheduled notifications.

Use schema migrations as versioned files and test them against the Neon `development` branch first. Do not apply schema changes to `production` as part of this initial setup.

## Deployment and secrets

- GitHub Pages serves only public frontend assets. It cannot safely hold database credentials, WhatsApp tokens, webhook secrets, or private API keys.
- Store backend secrets in the backend host's encrypted environment-variable settings.
- Keep `.env` files and local persistence out of Git.
- Configure production SMTP before inviting real users.
- Restrict CORS to the exact application origin, but still require authentication and authorization.
- Use HTTPS for all browser-to-API traffic.

## Release sequence

1. Complete repository and Git-history secret/data scans.
2. Remove demo identities and client-side password/session logic.
3. Implement and test Neon Auth client integration.
4. Implement API authentication and record-level authorization.
5. Create and test database migrations on Neon development.
6. Migrate each application domain and update the UI to call scoped API endpoints.
7. Harden WhatsApp endpoints and persistence.
8. Run automated security and regression tests.
9. Configure hosting, environment variables, SMTP, and production trusted origins.
10. Review the public repository contents and history; only then change repository visibility and enable Pages.
11. Migrate production data only after backup, validation, and an approved cutover plan.

## Known platform constraint

The Neon project is in `aws-sa-east-1`. Neon Functions are not available in that region according to the installed Neon platform guidance, so the API must be hosted separately and connect securely to Neon PostgreSQL.
