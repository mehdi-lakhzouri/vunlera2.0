# Vunlera backend

NestJS 11, TypeScript, PostgreSQL, Prisma 7, Redis and Better Auth 1.7.

This is the foundation: configuration, database schema, logging, API
conventions, authentication and authorization. ZAP scanning, AI pipelines and
the business modules are not here yet.

## Setup

Requires Node.js 24.9 or later (the unit tests load ES modules with `require`),
pnpm, PostgreSQL 17 and Redis 7.

```bash
pnpm install
cp .env.example .env        # then set DATABASE_URL, REDIS_URL, BETTER_AUTH_SECRET
pnpm db:generate
pnpm db:deploy              # apply the migrations
pnpm db:seed                # authentication policies, and the first ADMIN
pnpm start:dev
```

Use a separate database, for example `vunlera_next`. Never point `DATABASE_URL`
at the database of the legacy backend.

Public registration is disabled. To create the first ADMIN, set
`SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` before `pnpm db:seed`, then remove
them. The seed never changes an existing ADMIN or policy.

| URL                  | Content                              |
| -------------------- | ------------------------------------ |
| `/health/live`       | Process is up                        |
| `/health/ready`      | PostgreSQL and Redis are reachable   |
| `/api/docs`          | Swagger UI (off in production)       |
| `/api/v1/auth/*`     | Better Auth, native responses        |
| `/api/v1/users`      | Current user, delete, restore, purge |
| `/api/v1/audit-logs` | Audit trail, ADMIN only              |

## Structure

```text
prisma/schema/     one file per domain
prisma/migrations/ tables, then integrity rules Prisma cannot express
src/config/        validated environment
src/common/        request context, errors, response envelope, pagination
src/core/          Prisma, Redis, logging, health, mail, auth
src/modules/       audit, security policies, users, project access
test/              end-to-end tests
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

## Migrations

`prisma/migrations/*_integrity_rules` holds partial unique indexes, checks and
triggers written by hand. Read every generated migration before applying it, and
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
