# Take a Leap — data inventory before migration

Source reviewed: `take_a_leap_plataforma_integrada.html`, branch `migration/neon-pages`.

The current browser database is a single `db` object persisted under `localStorage` key `tal_demo_v2`. This inventory records collection names referenced by the application. It is not a production data export and must not be used to seed real users.

## Collections found

| Area | Current collections | Migration notes |
|---|---|---|
| Identity and student records | `users`, `students` | Replace browser passwords entirely. Map Neon Auth immutable user IDs to application profiles and student records. Keep private notes separate from student-visible profile fields. |
| Learning content | `lessons`, `activities`, `materialLibrary`, `resources`, `recommendedLinks`, `links`, `vocabulary`, `paths` | Content ownership, publication status, ordering, and audience visibility need explicit fields. |
| Student learning activity | `activityAttempts`, `activityCorrections`, `activityHintRequests`, `activityIntegrationEvents`, `activityProgress`, `activitySubmissions`, `activityVersions`, `homeworkRecords`, `homeworkSubmissions`, `studentHomeworks`, `studentHomeworkStatusNotifications`, `studentNotifications` | Every row must be scoped to the student and relevant activity/lesson. Students must only read their own submissions and feedback. |
| Lessons and classroom | `classroomSessions`, `lessonNotebooks`, `lessonPreparations`, `lessonAuditLog`, `teacherHomeworkNotifications` | Separate teacher-only notes and audit events from student-visible lesson material. |
| Scheduling | `events`, `scheduleNotifications` | Validate ownership and scheduling permissions server-side; store timestamps with timezone policy. |
| Finance | `payments`, `expenses`, `expenseRecurrences`, `extraRevenues`, `financialSnapshots`, `financeChangeHistory`, `proLaboreWithdrawals`, `reserveMovements`, `reserves` | Administrator-only access. Never expose finance rows to student tokens. Use decimal/numeric for money, not floating point. |
| Contracts and CRM | `contractChangeHistory`, `contractRequests`, `crmFollowUps`, `crmLeads`, `crmMappings`, `crmMarketingActions` | Administrative access; define retention and personal-data minimization before import. |
| Messaging | `messageHistory`, `quickReplies`, `whatsappConversations`, `whatsappNotifications` | Restrict to authorized staff; store consent and delivery status; avoid local JSON as the production source of truth. |
| Auditing and settings | `permanentAuditLog`, `settings` | Audit log should be append-only to application roles. Separate global settings from user-specific preferences. |

## Important source-code findings

- The prototype contains demo users and plaintext passwords in the initial JavaScript object.
- The current login compares email and password in browser memory.
- Password reset changes the local browser object; it does not verify identity with an authentication provider.
- The application stores the full database object in `localStorage` and the user ID in `sessionStorage`.
- The application footer describes the current state as a prototype whose data and changes are stored locally.
- A browser-only role check is not an authorization boundary. Every sensitive operation must be checked by the API/database.

## Migration rules

1. Do not migrate the hard-coded demo accounts or their passwords.
2. Do not import sample student records as real student accounts.
3. Create a verified Neon Auth identity first; link it to a student through a trusted staff workflow.
4. Never accept `role`, `student_id`, or ownership identifiers as authoritative just because the browser supplied them.
5. Use explicit database tables and foreign keys for sensitive domains. Avoid one giant JSON blob for all modules.
6. Apply row-level ownership checks in the API and, before exposing tables through the Neon Data API, enforce PostgreSQL RLS on every exposed table.
7. Migrate one module at a time and test teacher/admin/student permissions with separate accounts.
8. Keep the Data API disabled until its schema exposure, grants, and RLS policies have been reviewed.

## Next schema phase

The existing `app.profiles` and `app.students` tables are only the identity foundation. Next, design normalized tables for student-private profile data, lessons, assignments, submissions, and feedback. Finance, CRM, and messaging should follow separate permission reviews.
