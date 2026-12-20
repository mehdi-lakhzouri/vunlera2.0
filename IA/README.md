# Vunlera Security & AI Engine

FastAPI, SQLAlchemy 2, Celery, PostgreSQL, Redis. Python 3.13, managed by
[uv](https://docs.astral.sh/uv/) only.

This is the foundation: configuration, logs, errors, service authentication,
database, worker and probes. Language models, RAG, ZAP and MCP are not here yet;
their packages under `app/modules`, `app/ai` and `app/integrations` are empty.

## Setup

Requires uv, PostgreSQL 17 and Redis 7. All commands run from `IA/`.

```bash
uv sync                       # creates .venv, with the locked versions
cp .env.example .env          # then fill the two passwords and SERVICE_AUTH_SECRET
uv run python -c "import secrets; print(secrets.token_urlsafe(48))"   # one per value
uv run python -m scripts.bootstrap_database --docker-env ../docker/.env
uv run alembic upgrade head
```

The bootstrap connects as the administrator of `docker/.env`, then creates the
schema and the two roles named in `.env`. It can run again, for example to change
a password. Outside local Docker, set `DATABASE_ADMIN_URL` instead of passing
`--docker-env`.

## Run

```bash
uv run python -m app.main                               # API
uv run celery -A app.workers.celery_app worker          # worker, in another terminal
uv run celery -A app.workers.celery_app call system.ping # sends a test task
```

| URL                        | Content                                     |
| -------------------------- | ------------------------------------------- |
| `/api/v1/health/live`      | Process is up                               |
| `/api/v1/health/ready`     | PostgreSQL and Redis are reachable          |
| `/api/v1/identity`         | Who the service token speaks for            |
| `/api/docs`                | Swagger UI (off in production)              |

On Windows the worker runs one task at a time and ignores the time limits, because
Celery has no process pool there. Deploy it on Linux.

## Migrations

```bash
uv run alembic revision --autogenerate -m "add executions"
uv run alembic upgrade head
uv run alembic downgrade -1
uv run alembic check          # fails when a model has no migration
```

Import the models of a new feature in `migrations/env.py`, or Alembic will not see
them.

## Tests and checks

```bash
uv run ruff format --check
uv run ruff check
uv run pyright
uv run pytest
uv run pytest tests/unit      # needs no service
```

The integration and end-to-end tests **wipe** their database and their Redis
database, so they refuse to start unless the names end in `_test` and `/15`.
Disposable services:

```bash
docker run -d --rm --name vunlera-test-pg -p 127.0.0.1:55432:5432 \
  -e POSTGRES_USER=vunlera -e POSTGRES_PASSWORD=vunlera postgres:17-alpine
docker run -d --rm --name vunlera-test-redis -p 127.0.0.1:56379:6379 redis:7.4-alpine
```

Set `TEST_DATABASE_URL` and `TEST_REDIS_URL` to use others.

## Structure

```text
app/main.py        application factory and entry point
app/core/          configuration, database, Redis, Qdrant, logs, errors, security
app/api/v1/        routers that belong to no feature
app/modules/       business features, one package each
app/ai/            models, agents, workflows, prompts, knowledge
app/integrations/  ZAP, MCP, agents under test, backend-next
app/workers/       Celery application, options, task lifecycle
migrations/        Alembic
resources/         scenarios, policies and knowledge shipped with the code
scripts/           database bootstrap
```

## Conventions

**Responses** use `{ data, meta, error }`, as in backend-next. Return
`success(data)` and raise `AppError` for an expected failure. Validation errors
answer 400 with `[{ field, messages }]`. Keys are camelCase on the wire: derive
the schemas from `ApiModel`.

**Routes are closed by default.** A router added to `protected` in
`app/api/v1/router.py` needs a service token. Only the probes are public.

**Sessions.** Ask for a `SessionDep`: one transaction per request, committed before
the response is sent and rolled back on any error.

**Identifiers.** Every response carries `X-Request-Id`, always generated here, and
`X-Correlation-Id`, taken from the caller when well-formed. Both are in each log
line and follow the tasks into the worker.

**Logs** use the field names of backend-next (`eventType`, `requestId`, ...).
Request bodies and query strings are never logged, and sensitive keys are redacted.

**Tasks** must be idempotent: one that was running when its machine died runs
again. Raise `TransientTaskError` to retry with a growing delay. Any other
exception is final.

## Database boundary

The service shares the PostgreSQL database of backend-next but owns only the `ai`
schema. Users, sessions, projects and roles stay in `public`, managed by Prisma.

| Role                  | Used by             | Rights                              |
| --------------------- | ------------------- | ----------------------------------- |
| `vunlera_ai`          | API and worker      | Reads and writes rows in `ai`       |
| `vunlera_ai_migrator` | Alembic             | Owns `ai`                           |

Neither can read a table of `public`, and the bootstrap fails if one could. Store
user and project identifiers as plain UUID columns, without a foreign key.

## Service authentication

backend-next checks the user, the role and the project, then calls this API with
`Authorization: Bearer <JWT>`, signed with HS256 and `SERVICE_AUTH_SECRET`:

| Claim                    | Value                                             |
| ------------------------ | ------------------------------------------------- |
| `iss`, `aud`             | `vunlera-backend`, `vunlera-ai`                   |
| `iat`, `exp`             | At most `SERVICE_AUTH_MAX_TTL_SECONDS` apart (60) |
| `jti`                    | A new UUID for every call                         |
| `actorId`, `projectId`   | Optional UUIDs: for whom, and in which project    |

A token works once, so a retry needs a new one. Redis remembers the used ones; if
Redis is down, calls answer 503. No dependency is needed on the NestJS side:

```ts
import { createHmac, randomUUID } from 'node:crypto';

const encode = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

export function serviceToken(
  secret: string,
  context: { actorId?: string; projectId?: string } = {},
): string {
  const iat = Math.floor(Date.now() / 1000);
  const payload = {
    iss: 'vunlera-backend',
    aud: 'vunlera-ai',
    iat,
    exp: iat + 30,
    jti: randomUUID(),
    ...context,
  };
  const unsigned = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}`;
  const signature = createHmac('sha256', secret)
    .update(unsigned)
    .digest('base64url');
  return `${unsigned}.${signature}`;
}
```

To rotate the secret, give the new one to this service and move the old one to
`SERVICE_AUTH_PREVIOUS_SECRET`, switch backend-next, then remove the old one.

## Production

```bash
docker build -t vunlera-ai .
docker run --env-file <file> -p 8000:8000 vunlera-ai                                  # API
docker run --env-file <file> --no-healthcheck vunlera-ai \
  celery -A app.workers.celery_app worker                                             # worker
docker run --env-file <file> vunlera-ai alembic upgrade head                          # migrations
```

The health check of the image is the API's. To probe a worker, run
`celery -A app.workers.celery_app inspect ping` in its container.

With `APP_ENV=production` the process refuses to start without real passwords for
PostgreSQL and Redis, with a placeholder secret, with Qdrant but no API key, or
with a browser origin that is not https. Give `DATABASE_MIGRATION_URL` to the
migration container only. Terminate TLS in front of the API and keep it on a
private network.
