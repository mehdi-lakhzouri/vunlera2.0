# Vunlera backend

NestJS 11, TypeScript, PostgreSQL, Prisma 7, Redis and Better Auth 1.7.

It covers identity and access: accounts, invitations, sessions, second factors,
projects and their members, notifications and the audit trail. Projects declare the
targets they may test, with an approved scope. An ADMIN also configures the LLM
providers and the OWASP ZAP instance of the Python service in `IA/`. Authentication
profiles say how ZAP signs in to a target, and scans explore it. The AI pipelines are not
here yet.

Building a client? See [docs/frontend-integration.md](docs/frontend-integration.md).

## Setup

Requires Node.js 24.9 or later (the unit tests load ES modules with `require`),
pnpm, PostgreSQL 17 and Redis 7.

For local Docker, run `docker compose -f docker/docker-compose.yml up -d postgres redis`
from the repository root after configuring `docker/.env` from its example.
Create the dedicated database named by `LOCAL_DOCKER_DATABASE` before applying
migrations. The default name is `vunlera_next`, and the owner should be
`POSTGRES_USER` from `docker/.env`.

```bash
pnpm install
cp .env.example .env        # then set BETTER_AUTH_SECRET
pnpm db:generate
pnpm db:deploy              # apply the migrations
pnpm db:seed                # authentication policies, and the first ADMIN
pnpm dev
```

With `LOCAL_DOCKER_DATABASE` set, the API and Prisma read the PostgreSQL
credentials, the Redis port and its password from `docker/.env`. For another setup, set
`DATABASE_URL` and `REDIS_URL` explicitly and use a separate database from the
legacy backend.

Public registration is disabled. To create the first ADMIN, set
`SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` before `pnpm db:seed`, then remove
them. The seed never changes an existing ADMIN or policy.

| URL                            | Content                                    |
| ------------------------------ | ------------------------------------------ |
| `/health/live`                 | Process is up                              |
| `/health/ready`                | PostgreSQL and Redis are reachable         |
| `/api/docs`                    | Swagger UI (off in production)             |
| `/api/v1/auth/*`               | Better Auth, native responses              |
| `/api/v1/users`                | Own profile, account management            |
| `/api/v1/sessions`             | Own sessions                               |
| `/api/v1/invitations`          | Invite, resend, revoke, accept             |
| `/api/v1/projects`             | Projects, ownership, members               |
| `/api/v1/projects/:id/targets` | Targets and their scope                    |
| `…/targets/:id/auth-profiles`  | How ZAP signs in to a target, and tests    |
| `…/targets/:id/scans`          | Scans: prepare, run, stop, results         |
| `/api/v1/scans`                | Scans of every project one can open        |
| `/api/v1/scan-options`         | Types, presets and limits of the scans     |
| `/api/v1/findings/*`           | What the scans observed, and its analyses  |
| `/api/v1/notifications`        | Own notifications                          |
| `/api/v1/security-policies`    | Session and MFA rules, ADMIN only          |
| `/api/v1/audit-logs`           | Audit trail, ADMIN only                    |
| `/api/v1/ai/*`                 | LLM administration, ADMIN only             |
| `/api/v1/knowledge`            | Documents of OWASP and MITRE, ADMIN only   |
| `/api/v1/agent-activity/*`     | Traces of the agent runs, ADMIN only       |
| `/api/v1/zap/*`                | OWASP ZAP, ADMIN only; `/summary` for all  |
| `/api/v1/zap/rules/*`          | Catalog of ZAP rules; ADMIN refreshes it   |
| `/api/v1/zap/policies/*`       | Active scan policies; ADMIN refreshes them |

## Structure

```text
prisma/schema/     one file per domain
prisma/migrations/ tables, then integrity rules Prisma cannot express
src/config/        validated environment
src/common/        request context, errors, response envelope, pagination
src/core/          Prisma, Redis, logging, health, mail, auth, client of the AI service
src/modules/       audit, security policies, users, sessions, account security, invitations,
                   notifications, projects, project access, targets, authentication
                   profiles, scans, findings, AI settings, knowledge,
                   agent activity, ZAP
test/              end-to-end tests
docs/              guide for the frontend
```

## Conventions

**Responses** use `{ data, meta, error }`. `meta` always has `requestId` and
`timestamp`, and `pagination` (`page`, `limit`, `total`, `totalPages`) on lists.
Error codes are listed in `src/common/errors/error-codes.ts`. Better Auth routes
keep their own format.

**Routes are closed by default.** Every handler declares one of `@Public()`,
`@AnyRole()` or `@RequirePermissions()`; without one it answers 403. Project data
also needs `ProjectAccessService`: a global role alone never grants access to a
project, except for ADMIN.

**Soft delete.** `prisma.db` hides deleted rows and refuses hard deletes.
`prisma.unscoped` sees everything: keep it for restore, permanent deletion and
Better Auth. Nested `include` is not filtered, so add `where: { deletedAt: null }`
there.

**Audit.** `AuditService.record(event, tx)` writes in the caller's transaction:
no log, no change. The database rejects any update or delete on `audit_logs`.

**Logs.** Readable in development, silent in tests, JSON in production. Request
bodies are never logged and sensitive keys are redacted.

## Invitations

Accepting an invitation is the only way to get an account. Better Auth's
`/admin/create-user` is disabled, so nobody ever handles someone else's password.

1. An ADMIN calls `POST /api/v1/invitations` (or `/bulk`, up to 50) with an
   address, a global role and, optionally, a project and a project role.
2. The invitee receives a link to `FRONTEND_URL/accept-invitation#token=…`,
   valid for 48 hours. Only the SHA-256 of the token is stored.
3. The page reads the token after the `#`, calls `POST /invitations/preview`,
   then `POST /invitations/accept` with a name and a password.
4. One transaction uses up the token, creates the account with a verified
   address, joins the project, and writes the audit entries and notifications.
5. The invitee signs in. If the role requires MFA, everything else stays closed
   until a second factor is set up.

Resending replaces the token, at most once a minute. An invitation stops working
if the ADMIN who issued it is suspended, demoted or deleted; another ADMIN can
resend it. `lastSentAt` is null when the mail server refused the message.

## Authentication and sessions

Better Auth serves sign-in, passwords, e-mail verification and second factors
under `/api/v1/auth`. Its routes are closed by default too: only those listed in
`security.plugin.ts` answer, the others give 404.

- PostgreSQL decides whether a session is valid, on every request. Redis only
  saves the lookup: revoking, suspending or changing a policy applies at once.
- A session ends after `idleTimeoutMinutes` without activity, and in any case
  `sessionMaxMinutes` after the sign-in.
- `/sessions` lists and ends one's own sessions, `/users/:id/sessions` those of
  anyone for an ADMIN.
- `POST /auth/change-email` needs a sign-in of less than 15 minutes, then a link
  opened from the current address and one from the new address. The change ends
  every session.
- `POST /users/:id/password-reset` sends the usual reset link to the user. The
  frontend receives the token at `/reset-password?token=…`.

## Second factors and critical actions

Authenticator app, recovery codes and passkeys are Better Auth's, under
`/auth/two-factor/*` and `/auth/passkey/*`. A passkey counts as two factors.
`GET /users/me/security` shows what is set up and how many codes are left.

- When the policy of the role requires MFA, a session without it can only enrol,
  and the last factor cannot be removed. Database triggers have the last word, so
  that simultaneous removals cannot leave an account without any.
- A code of the authenticator app works once, at sign-in, set-up and
  reauthentication. Redis remembers it for all instances; if Redis is down, codes
  are refused.
- Critical actions need an identity proven less than 15 minutes ago: changing
  factors or the e-mail address, roles, MFA resets, permanent deletions.
  `SESSION_NOT_FRESH` is answered by `POST /sessions/current/reauthenticate`.
  Its failures count towards the sign-in lockout, like those of every route that
  asks for the password.
- Trusted devices are forgotten when the password changes or a factor is reset.
- `POST /users/:id/mfa/reset` is for a user who lost every factor.
- New passwords are looked up on Have I Been Pwned, which only receives the first
  five characters of their SHA-1. If it does not answer within 3 seconds the
  password is accepted and a warning is logged. Set
  `BREACHED_PASSWORD_CHECK_ENABLED=false` without internet access.

## Security policies

One row per role: `mfaRequired`, `idleTimeoutMinutes` and `sessionMaxMinutes`
(5 to 1440, idle at most the maximum). `PATCH /security-policies/:role` takes
effect on the next request of every open session, is audited with the old and new
values, and notifies the other ADMINs. `mfaRequired: false` lets the accounts of a role
sign in with a password alone. Those that have a factor are still asked for it, until
they remove it.

## Notifications

`GET /notifications` lists one's own, newest first, with the `unread`, `type` and
`severity` filters. `/unread-count`, `POST /:id/read` and `POST /read-all` complete
it. Nobody reads someone else's, ADMIN included.

The owner of an account is also told by e-mail when its password, address, role or
second factors change, and when it is locked, suspended or active again
(`SecurityAlertsService`). An address change is announced to the previous address.
The e-mail gives the IP address and device, except for what an ADMIN did.

## E-mails

Each e-mail has a text part, written next to the code that sends it, and an HTML
part from a Handlebars template in `src/core/mail/templates`. Values are escaped
and the logo is attached. The `User-Agent` is summed up ("Edge on Windows"), never
quoted, because whoever sends the request chooses it. The tests render every e-mail
and fail when a variable is missing.

## CAPTCHA

With `TURNSTILE_SECRET_KEY`, sign-in and password reset requests need a Cloudflare
Turnstile token, checked before the password. Without an answer from Cloudflare
they are refused.

## Audit

Every change writes its audit entry in its own transaction. `GET /audit-logs` is
for ADMIN, with filters on action, outcome, resource, user, project, request and
dates. Three of them give a history:

- `resourceId`: one resource.
- `userId`: what someone did, and what was done to them.
- `projectId`: one project and its members.

Entries cannot be changed or deleted: there is no route for it, and the database
refuses UPDATE, DELETE and TRUNCATE. They stay when the user or project is gone.
In production, connect with a role that does not own the tables, because an owner
can drop the triggers.

## Users

ADMIN lists and manages accounts; everyone reads and edits their own profile at
`/users/me/profile`. These routes replace Better Auth's `/admin/*` and
`/update-user`, which are disabled: here a change and its audit entry share one
transaction.

- Changing a role or suspending someone ends their sessions. Nobody can do it to
  themselves, and the last active ADMIN is protected by the database.
- Becoming VIEWER lowers the user's project roles to VIEWER, and is refused while
  they own projects.
- A suspension has a reason, shown to ADMIN only, and may have an end date.
- Deletion works as for projects: `DELETE`, `/restore`, then `/permanent`.

## Projects

ADMIN manages projects, owners and members. The owner and the members read them.

| Visibility | Owner and members | Everyone else                       |
| ---------- | ----------------- | ----------------------------------- |
| `PRIVATE`  | Full view         | Answers 404, as if it did not exist |
| `INTERNAL` | Full view         | Summary in the list, 403 on details |

- A global VIEWER can own no project and can only be a project VIEWER.
- `engagementStartsAt` and `engagementEndsAt` go together. `engagementStatus` is
  computed from them: `NOT_SET`, `UPCOMING`, `OPEN` or `CLOSED`.
- `type` says what the project tests: `WEB_APPLICATION` only for now. It cannot change.
- An archived project is read-only until it is unarchived.
- `DELETE /projects/:id` can be undone with `/restore`. `/permanent` cannot: it
  needs a project that is already deleted and a recent sign-in.

## Targets

A target declares an application that its project may test. Nothing here calls its
address, not even to check that it exists.

| Action                              | Who                                   |
| ----------------------------------- | ------------------------------------- |
| Read                                | ADMIN, the owner, every member        |
| Create, change, archive, unarchive  | ADMIN, the owner, PENTESTER members   |
| Approve the scope                   | ADMIN, the owner (their own work too) |
| Delete, restore, remove permanently | ADMIN                                 |

- **Address.** `http` or `https`, without credentials, query or fragment. It is stored
  in one spelling, so a target exists once per project; names are unique too.
  Metadata services, link-local and multicast addresses are refused. Private and
  loopback ones are allowed, for laboratories.
- **Scope.** `allowedOrigins`, `includePaths` and `excludePaths`. Paths are prefixes by
  whole segments, without wildcards, and an exclusion wins. The address must be inside.
  Left out, the scope is the address and what is below it.
- **Approval.** It is of one `scopeRevision`: send the one that was reviewed, and
  `TARGET_SCOPE_CHANGED` means that someone changed it since. The project needs an
  authorisation reference and a testing period that is not over.
- **Withdrawal.** Another address, environment or scope raises the revision and
  withdraws the approval; a CHECK constraint makes the two inseparable. Changing the
  authorisation reference of the project, or removing it or the period, withdraws the
  approval of all its targets. Moving the dates does not: a scan must check
  `engagementStatus` when it starts.
- An archived target is read-only. In an archived project nothing can change.

## Authentication profiles

Under `/projects/:projectId/targets/:targetId/auth-profiles`. A profile says how ZAP
signs in to the target, with which test account, and what proves it. The Python service
stores the profiles, encrypts the credentials and runs the tests: see
[its README](../IA/README.md#authentication-profiles) for the methods, the statuses and
what must be configured first. This API decides who may do what, and on which addresses.

| Action                                          | Who                                 |
| ----------------------------------------------- | ----------------------------------- |
| Read, history                                   | ADMIN, the owner, members           |
| Create, change, test, approve a script, archive | ADMIN, the owner, PENTESTER members |
| Delete, restore, list the deleted ones          | ADMIN                               |

A global VIEWER has no access. The credentials are never returned, and replacing them
needs a recent sign-in.

- **Scope.** The login page and the page used as a proof must be inside the scope of the
  target. For the logout address only the host is checked, because a scope usually
  excludes it. This is checked when saving, and again when testing.
- **Test.** It needs an approved scope and an `OPEN` engagement, read under the lock that
  every change of the target takes. The service gets the approved origins and the end of
  the engagement; what it receives is valid for two minutes.
- **Withdrawal.** Changing the scope or the engagement, archiving or deleting the target
  or the project stops the running tests. If the Python service is down the change is
  still made, and the authorisation ends by itself.
- **Permanent deletion** of a target or a project erases its profiles, its scans and their
  findings first, with the agent runs for a project, and is refused while the Python service
  does not answer. What the AI calls cost and the audit trail stay. Without `AI_SERVICE_URL`
  this is skipped: do not remove it from an installation that has some.
- **Audit.** Every change and test, without the credentials, the request body or the hint.

## Scans

Under `/projects/:projectId/targets/:targetId/scans`. A scan is prepared as a `DRAFT`,
then validated: it becomes `READY`, its configuration no longer changes, and it can run
once. The Python service holds, checks and runs the scans: see
[its README](../IA/README.md#scans) for the presets, the statuses and what is
refused. `ACTIVE` and `FULL` attack the target with a policy of ZAP, and any type can run
signed in, with an authentication profile of the target.

| Action                             | Who                                   |
| ---------------------------------- | ------------------------------------- |
| Read, search                       | ADMIN, the owner, members             |
| `GET /scan-options`                | Every role                            |
| Everything else, attacks included  | ADMIN, the owner, PENTESTER members   |

A `VIEWER` never launches a scan. No type needs another approval: the approved scope and the
open testing period are the authorisation.

- **Search.** `GET /api/v1/scans` lists the scans of every project one can open, with the names
  of the project, the target and the creator. Another project gives an empty list.
- **Options.** Each type has a `blocker`: why it cannot run now, such as `POLICIES_STALE`, or
  null. Every role reads the code; only ADMIN gets the names of the missing add-ons.
- **Preview** saves nothing. It answers the effective configuration, and `issues`: all that
  would prevent the validation, the scope and the testing period included. `notices` prevent
  nothing.
- **Validation** needs an approved scope and an `OPEN` engagement, read under the lock that
  every change of the target takes.
- **Start** checks them again and answers at once: read the scan again to follow it.
- **Withdrawal** stops the scans, as it does the sign-in tests. If the Python service is down
  the scan goes on until the end of the engagement or its own limits: cancel it then.
- **Import.** `POST …/scans/import` takes the report *Traditional JSON* of another ZAP, in
  `multipart/form-data`, up to 10 MB. It needs an approved scope, whose limits filter the
  alerts, but no open testing period: nothing runs. The file is kept as it was sent: see
  [Uploaded files](#uploaded-files).
- **Description of an API.** `POST …/scans/api-descriptions` takes an OpenAPI or WSDL file, in
  `multipart/form-data`, up to 5 MB, for the `apiImport` of a scan. Nothing is called. The
  preview then tells which operations the scan would call. The Python service keeps the file, and
  erases it after a day when no scan uses it.
- **Results**: `/:id/resources`, `/:id/site-tree?parent=` and `/:id/alerts`. The alerts are
  those of ZAP: nobody has reviewed them.
- **Scope.** The service gets the scope of the target. One sent in a request is ignored.
- **Audit.** `SCAN_CREATED`, `SCAN_UPDATED`, `SCAN_VALIDATED`, `SCAN_ARCHIVED`,
  `SCAN_STARTED`, `SCAN_CANCELLED`, `SCAN_IMPORTED`, `SCAN_API_DESCRIPTION_ADDED`. A start names
  the type, the policy, the profile, the API with its writes, and the hash of the configuration;
  an import or a description, the hash of the file, never its content.

## Findings

Under `/api/v1/findings`. The scans and the imports write them, and only the decision of a person changes
one: its `reviewState`. A finding groups the alerts about the same thing: see
[its README](../IA/README.md#findings) for what is merged.

| Route                  | Answers                                                         |
| ---------------------- | --------------------------------------------------------------- |
| `GET /`                | A page, with the names of the project and of the target         |
| `GET /stats`           | Counts by severity, confidence, new and recurring; same filters |
| `GET /:id`             | One, with the documentation of its rule                         |
| `GET /:id/occurrences` | Every alert behind it, with its scan, newest first              |
| `GET /:id/guidance`    | What OWASP and MITRE say about its weakness                     |
| `GET /:id/evidence`    | What shows it: extracts, requests and answers |
| `GET /:id/analyses`    | What the Validation Agent proposed, what a person decided, and whether another analysis can start |
| `POST /:id/analyses`   | Starts one: 202, then `GET /:id/analyses/:analysis` follows it |
| `POST /:id/analyses/:analysis/cancel` | Stops it                                         |
| `POST /:id/analyses/:analysis/review` | `{ verdict, comment }`, once for each analysis   |
| `GET /:id/reviews`     | What people decided, with or without an analysis, newest first  |
| `POST /:id/reviews`    | `{ verdict, comment }`, without the agent and for any kind of finding. 409 while a proposal waits |
| `POST /analyses/preview` | `{ findingIds }`, 100 at most: which ones can be analysed, and why not the others. Starts nothing |
| `POST /analyses`       | Starts them: 202 with those that started and those left out. 409 when the AI is stopped or its budget is used up |
| `POST /analyses/cancel` | Stops those that are not over                                  |

- **Who.** Every role, for the projects that one can open, as for the scans. A filter on another
  project or target gives an empty list and zeros; a finding of another project answers the
  same 404 as an unknown one.
- **Filters.** `projectId`, `targetId`, `scanId`, `severity` and `confidence` (repeated: any of
  them), `cweId`, `source`, `search`, `tracking`, `evidence`, `firstSeenFrom`, `firstSeenTo`,
  `lastSeenFrom`, `lastSeenTo`, `aiVerdict`, `analysisState`, `ids`. Sorted by `severity`, `title`, `firstSeenAt` or `lastSeenAt`.
- **Evidence.** Same access as the finding, of all the scans, of one (`scanId`) or of one
  occurrence (`alertId`). The texts are short and masked by the Python service,
  and come from the application that was tested: show them as text, never as HTML.
- **Analyses.** Everybody reads them. To start, stop or review one takes ADMIN, the owner of the
  project or one of its PENTESTER members, as for a scan (`aiAgent: execute`, `finding: validate`), and a
  target that is not archived, except to stop. The permissions are checked here; the Python service runs the agent.
  The person who decides comes from the session, never from the body.
- **Several at once.** Nothing groups them: each finding keeps its analysis, its check of the project
  and its audit entry. They wait behind the scans and the single analyses, and never start a scan.
- **Audit.** Reading is not recorded, as for the scans. `FINDING_ANALYSIS_STARTED`,
  `FINDING_ANALYSIS_CANCELLED` and `FINDING_REVIEWED`, with the verdict and without the comment.

## Uploaded files

`FileStorage` (`src/core/storage/`) keeps the reports that are imported, and nothing else yet:
in the folder `UPLOADS_DIR`, or in a bucket when `S3_BUCKET` is set. Production needs a
bucket, because the disk of a container does not outlive it.

```
scan-reports/<project ID>/<target ID>/2026-12-25_210638Z_shop-front_zap-report_1c2d3e4f.json
```

- **Names.** Date and time (UTC), target, kind of file, then the start of the ID of the scan.
  The name that the user gave to the file is not kept. `SCAN_IMPORTED` in the audit trail
  holds the whole key and the SHA-256 of the file.
- **Unlike the alerts, the file is not masked**: it may hold the cookies and the answers of the
  target. No route gives it back. The bucket must be private, encrypted and without a public
  policy.
- The file is stored before the scan is created, and removed when the import fails: when the
  storage does not answer, nothing is imported (503).
- It is erased with its target or its project, on their permanent deletion. A versioned bucket
  also needs a lifecycle rule for the older versions.
- The rights that it needs: `s3:PutObject`, `s3:DeleteObject` on the files, and `s3:ListBucket`.

## AI settings

The Python service in `IA/` stores the LLM providers, models, profiles, policy and
usage, and validates every change. This API only decides who may call it and keeps
the audit trail: no table here, and DTOs without validators that only document the
routes. `ai-live.e2e-spec.ts` fails when they differ from the Python schemas.

- Set `AI_SERVICE_URL` and `SERVICE_AUTH_SECRET`. Without them, or when the service
  is down, `/api/v1/ai/*` answers 503 `AI_SERVICE_UNAVAILABLE` and the rest works.
- `AiServiceClient` signs a new token for each call, valid 30 seconds and once, with
  the ID of the user. It forwards the correlation ID.
- A change is audited before it is sent. If the service refuses it, the entry is
  rolled back; if it does not answer, a `FAILURE` entry stays, because the change may
  have been made. API keys are redacted.
- Providers and the policy need a recent sign-in.
- `GET /ai/status` is the health of that service. It includes the result of the last
  ZAP check, and stays apart from `/health/ready`.

## OWASP ZAP

The Python service keeps the settings of one ZAP instance and is alone to call it: see
its README for the connection statuses. An administrator sets the address and API key
on the OWASP ZAP page. This API handles authorization, audit and forwarding.

- `/zap/summary` tells every role whether ZAP is available, its version and what it can
  do. The address, the errors and the add-ons are for ADMIN, and nobody reads the key.
- Changing the settings or the key needs a recent sign-in.
- `POST /zap/check` answers 200 with a `status` even when ZAP fails, and is audited.
- `/zap/callbacks` is the server that an attack may ask the application to call, for ADMIN.
  Changing it needs a recent sign-in, and the audit trail never has its token.
- `/zap/rules` is the catalog of scan rules, for every role. `POST /zap/rules/sync` is for
  ADMIN and works like the check. Its audit entry has the counts, or the reason.
- `/zap/policies` does the same for the active scan policies. Nothing here changes one.

## Knowledge

`GET /knowledge` lists the documents of OWASP and MITRE that the Python service keeps, with their
version and licence. `POST /knowledge/sync` reads them again in a worker: it answers 202, and is
audited as `KNOWLEDGE_UPDATE_STARTED`. Both are for ADMIN (`aiSettings: manage`). Everybody reads the
extracts on a finding, through `GET /findings/:id/guidance`, with the same access as the finding. See
[its README](../IA/README.md#knowledge).

## Agent activity

`GET /agent-activity` lists the agent runs of every project, `/agent-activity/:id` tells what one did,
and `/agent-activity/tracing` whether copies leave for LangSmith. All are for ADMIN
(`aiSettings: manage`) and only read. No answer holds a prompt, a result or a key. It is not the audit
log, which stays here. See [the README of the Python service](../IA/README.md#tracing).

## Migrations

`*_integrity_rules`, `*_second_factor_rules` and `*_targets` in `prisma/migrations` hold
partial unique indexes, checks and triggers written by hand. Read every generated migration before applying it, and
make sure it does not drop them.

## Tests

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e
```

The end-to-end tests run the real application. Only SMTP is replaced. They
**wipe** their database and flush their Redis database, so they refuse to start
unless the names end in `_test` and `/15`. Disposable services:

```bash
docker run -d --rm --name vunlera-test-pg -p 127.0.0.1:55432:5432 \
  -e POSTGRES_USER=vunlera -e POSTGRES_PASSWORD=vunlera postgres:17-alpine
docker run -d --rm --name vunlera-test-redis -p 127.0.0.1:56379:6379 redis:7.4-alpine
```

Set `TEST_DATABASE_URL` and `TEST_REDIS_URL` to use others.

The passkey tests drive an installed browser with a virtual authenticator:
Microsoft Edge on Windows, Google Chrome elsewhere. `TEST_BROWSER_CHANNEL` selects
another [Playwright channel](https://playwright.dev/docs/browsers).

The Python service is simulated too. With `TEST_AI_SERVICE_URL` and
`TEST_AI_SERVICE_SECRET`, `ai-live.e2e-spec.ts` also checks that both services agree.
Point them to a service on a disposable database: see the `backend` job in
`.github/workflows/ci.yml`.

Cloudflare is simulated, except with `TEST_TURNSTILE_LIVE=true`, which also asks
the real service with Cloudflare's public test keys.
