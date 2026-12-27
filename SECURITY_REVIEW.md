# Initial security review — Take a Leap

Date: 2026-12-27  
Scope: `take_a_leap_plataforma_integrada.html`, `whatsapp_backend.js`, repository structure.  
Target branch: `migration/neon-pages`

## Executive summary

The current application is a browser-based prototype. It must not be published as a production student-management platform or used with real student, financial, lesson, or communication data until the items below are addressed.

This review is an initial static inspection, not a penetration test or a complete security certification.

## Findings

### Critical — authentication and account data live in the browser

- The HTML embeds demonstration accounts and fixed passwords.
- Passwords are compared in browser JavaScript.
- Passwords are stored as part of the browser-side application object.
- The password reset flow changes the local object without proving control of the email address.
- Session identity is stored in `sessionStorage`; it is not a server-validated session.
- Student creation paths assign a fixed initial password.

**Required action:** replace browser-side authentication with Neon Auth. Remove all demo credentials and fixed passwords from the production application. Password reset and email verification must be handled by the identity provider.

### Critical — browser receives the complete application data object

The application stores many data groups in one object, including student records, private notes, lessons, activity submissions, homework, finance, schedule, audit history, and WhatsApp-related data.

**Required action:** move persistence and authorization to the backend. The server must return only the records the authenticated user is allowed to access. A student must never receive another student's records or administrative/financial collections.

### High — local browser storage is used for application data

The HTML uses `localStorage` and `sessionStorage` for application state, drafts, answers, and session identity.

**Required action:** keep only non-sensitive temporary UI preferences/drafts in browser storage where appropriate. Persist student records, submissions, notes, financial data, and authorization state on the server.

### High — WhatsApp backend has fail-open authorization paths

Initial inspection found routes that accept requests when `WEBHOOK_SECRET` is empty, and the Meta signature check accepts requests when `WHATSAPP_APP_SECRET` is empty.

**Required action:** fail closed when required secrets are absent; validate Meta signatures on webhook POSTs; use separate authentication for internal application routes; add request-size limits and input validation to every route.

### High — permissive CORS

The WhatsApp backend responds with `Access-Control-Allow-Origin: *`.

**Required action:** allow only the deployed application origin(s), and do not treat CORS as authentication.

### High — local JSON persistence and in-memory scheduling

WhatsApp data is stored in a local JSON file. Scheduled jobs and idempotency state are held in memory, so they can be lost on restart or behave inconsistently across multiple instances.

**Required action:** persist messages, links, delivery status, and scheduled jobs in PostgreSQL; use durable job processing or a managed scheduler.

### Medium — embedded HTML and activity frames need review

The application uses dynamic HTML insertion, generated documents, external resources, and sandboxed activity iframes.

**Required action:** review untrusted HTML paths, iframe sandbox permissions, message origin checks, external dependencies, and Content Security Policy. Do not assume a random message token replaces origin and authorization checks.

## Required release gates

- [ ] Remove demo accounts, fixed passwords, and client-side password logic.
- [ ] Integrate Neon Auth and verify sign-up/in, sign-out, session restoration, email verification, and password reset.
- [ ] Enforce authorization in the API for every read and write.
- [ ] Ensure students can access only their own permitted records.
- [ ] Move application persistence from browser storage to PostgreSQL.
- [ ] Harden the WhatsApp backend and persist its state in PostgreSQL.
- [ ] Add automated tests for authentication, authorization, and cross-student data isolation.
- [ ] Scan the complete repository for secrets and personal data.
- [ ] Confirm production SMTP, trusted origins, HTTPS, backups, and operational monitoring.
- [ ] Perform a final review before changing repository visibility or enabling public deployment.

## Important limitations

This review does not establish that the repository contains no other secrets or personal data. A complete repository and history scan is still required before making it public. Removing a secret from the latest commit does not remove it from Git history; any exposed credential must be rotated.
