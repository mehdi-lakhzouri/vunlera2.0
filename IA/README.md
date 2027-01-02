# Vunlera Security & AI Engine

FastAPI, SQLAlchemy 2, Celery, PostgreSQL, Redis. Python 3.13, managed by
[uv](https://docs.astral.sh/uv/) only.

It holds the foundation (configuration, logs, service authentication, database,
worker, probes), the administration of the LLM providers and the service that calls
them, the connection to OWASP ZAP and the scans it runs, and the harness that runs agent
workflows with [skills](#skills), [tools](#tools) and [MCP documents](#mcp-documents).
Security agents and RAG are not here yet: create their package with their first code.

## Setup

Requires uv, PostgreSQL 17 and Redis 7. All commands run from `IA/`.

```bash
uv sync                       # creates .venv, with the locked versions
cp .env.example .env          # then fill the passwords and the two secrets, as explained there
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

The worker can also run in Docker, next to PostgreSQL and Redis, with the same `.env`.
Do not run both. From `docker/`, and again after each change of the code or of `.env`:

```bash
docker compose --profile worker up -d --build worker
docker compose logs -f worker
```

| URL                        | Content                                     |
| -------------------------- | ------------------------------------------- |
| `/api/v1/health/live`      | Process is up                               |
| `/api/v1/health/ready`     | PostgreSQL and Redis are reachable          |
| `/api/v1/identity`         | Who the service token speaks for            |
| `/api/v1/ai/*`             | LLM providers, models, profiles, policy, usage |
| `/api/v1/zap/*`            | OWASP ZAP: settings, connection check, add-ons |
| `/api/v1/zap/callbacks`    | The server that an attack asks to be called |
| `/api/v1/zap/rules/*`      | Catalog of the scan rules of ZAP            |
| `/api/v1/zap/policies/*`   | Catalog of the active scan policies of ZAP  |
| `/api/v1/scans/*`          | Scans: configuration, execution, results, imports |
| `/api/v1/agent-runs/*`     | Agent runs: start, follow, answer, cancel   |
| `/api/v1/agent-activity/*` | Traces of the agent runs, for administrators |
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

Import the tables of a new feature in `migrations/env.py`, or Alembic will not see
them. Add `DROP TYPE` by hand to a downgrade that removes an enum.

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
docker run -d --rm --name vunlera-test-qdrant -p 127.0.0.1:56333:6333 qdrant/qdrant:v1.18.3
```

Set `TEST_DATABASE_URL`, `TEST_REDIS_URL` and `TEST_QDRANT_URL` to use others. The tests **drop** the
`knowledge_` collections of that Qdrant.

## Structure

```text
app/main.py        application factory and entry point
app/core/          configuration, database, Redis, Qdrant, logs, errors, security
app/api/v1/        routers that belong to no feature
app/modules/       business features, one package each
app/ai/            LLM service, its tables, limits and redaction
app/integrations/  external tools: OWASP ZAP
app/workers/       Celery application, options, task lifecycle
migrations/        Alembic
resources/         scenarios, policies, knowledge and evaluation shipped with the code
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

## Language models

A feature names a profile and never a model:

```python
service = LlmService(database, CredentialCipher(settings.credential_encryption_key))
result = await service.complete_structured(
    ProfileName.REASONING, messages, Verdict, Origin(project_id=..., user_id=...)
)
result.output  # a validated Verdict
```

`complete` returns text and `embed` vectors. A failure is an `LlmError` with a code
from `app/ai/errors.py`. At the end of an event loop, in a Celery task for example,
call `app.ai.providers.client.close()`.

For every attempt the service:

1. picks an enabled model of an enabled provider, with the capability the call
   needs;
2. hides passwords, tokens, cookies, keys and e-mail addresses. Hosts, URLs and IP
   addresses stay, because an analysis needs them;
3. checks the policy and records the highest possible cost, under one lock;
4. makes one HTTP request, with a timeout;
5. writes the real tokens, cost and latency to `ai_usage_logs`, never the prompt or
   the answer.

| Failure                                                         | Retried | Fallback |
| --------------------------------------------------------------- | ------- | -------- |
| `RATE_LIMITED`, `TIMEOUT`, `UNAVAILABLE`, `INVALID_OUTPUT`      | Yes     | Yes      |
| `AUTHENTICATION`, `MODEL_NOT_FOUND`                             | No      | Yes      |
| Invalid, filtered, truncated or too long; refused by the policy | No      | No       |
| `THINKING_NOT_DISABLED`                                         | No      | No       |

Only this service retries: LiteLLM and its HTTP clients never repeat a call.

| Table               | Content                                                       |
| ------------------- | ------------------------------------------------------------- |
| `ai_providers`      | Accounts at OpenAI, Anthropic, Gemini and xAI                 |
| `ai_models`         | Approved models: limits, capabilities, prices                 |
| `ai_model_profiles` | `FAST`, `REASONING`, `REPORTING`, `EMBEDDING`; versioned      |
| `ai_policies`       | One row, `global`: budgets, rates, redaction, emergency stop  |
| `ai_usage_logs`     | One row per attempt, with its agent run when there is one     |

**API keys** are encrypted with `CREDENTIAL_ENCRYPTION_KEY`, which is not in the
database. No response or log contains one. If that key is lost or replaced, every
API key must be entered again.

**Costs** are estimates: our prices times the tokens the provider reports. Discounts
are ignored, and a call that timed out counts at its highest cost. Set a limit at
the provider too.

**LiteLLM** speaks to the providers and knows the limits and prices of common
models. Only `app/ai/providers/client.py` imports it. To add a provider that it
supports, add a value to `ProviderType` and a migration. Importing it takes several
seconds, so the service loads it while it starts: otherwise the first call after a
start would outlast backend-next's 15-second timeout. If it cannot load, the service
still starts and logs `llm.preload_failed`.

**First configuration**: one provider, one chat model and the `FAST` profile are
enough. Add `REASONING`, `REPORTING`, `EMBEDDING` or a fallback when a feature uses
them.

### Thinking

Some models reason before they answer. `thinkingMode` of a profile sets it:

| Mode       | What is sent                                                           |
| ---------- | ---------------------------------------------------------------------- |
| `DEFAULT`  | Nothing: the provider decides, as for the profiles made before it      |
| `ENABLED`  | A medium effort. Allow a larger `maxOutputTokens`: thinking counts in it |
| `DISABLED` | No thinking at all                                                     |

A mode that a model cannot follow is refused, for the primary and for the fallback, when
the profile is saved and again at each call. LiteLLM alone would not do: it turns "none"
into "minimal" or "low" for Gemini 3, without a word. `app/ai/providers/thinking.py` reads
what LiteLLM would send, and its catalog:

| Models                                       | `ENABLED` | `DISABLED`                 |
| -------------------------------------------- | --------- | -------------------------- |
| Gemini 2.5 Flash and Flash-Lite              | Yes       | Yes                        |
| Gemini 2.5 Pro, Gemini 3 and later           | Yes       | No: they always think      |
| GPT-5.1 and later, when the catalog says so  | Yes       | Yes                        |
| GPT-5, o-series, recent Grok                 | Yes       | No                         |
| Claude up to 4.8, Sonnet 5, Opus 5, Haiku 5.5 | Yes      | Yes                        |
| Other Claude 5                               | Yes       | No                         |
| Unknown to the catalog, on a server of ours  | Declared  | Declared, then checked     |
| Unknown to the catalog, at the provider      | No        | No                         |

"Declared" is the `reasoning` capability of the model, which an administrator sets. If a
model thinks although it was told not to, the call fails with `THINKING_NOT_DISABLED`.
Thinking tokens are output tokens: they are paid and logged. What the model thought is
dropped as soon as the answer is read: it is in no log, checkpoint or result.

### Ollama

A provider of type `OLLAMA` is a local server. LiteLLM calls it with the OpenAI protocol at
`<address>:<port>/v1`. It has no key and its models cost 0. An ADMIN adds it in the screen
**AI settings → Providers**, in three steps:

1. `POST /ai/ollama/discover` checks the address and lists the installed chat models, with
   the context of those that are loaded.
2. `POST /ai/ollama` checks that the model exists and can chat, then saves the provider and
   this first model together. The other models are added in **Models**.
3. `POST /ai/providers/{id}/test` sends a short prompt to the model, through LiteLLM.

The address is the one the AI engine uses, not the one of the browser:

| Address | Outside production | In production |
| --- | --- | --- |
| This machine, a private IP address, `host.docker.internal` | accepted | in `OLLAMA_ALLOWED_HOSTS`, over HTTPS |
| Another host name, a public IP address | in `OLLAMA_ALLOWED_HOSTS` | in `OLLAMA_ALLOWED_HOSTS`, over HTTPS |
| Link-local (cloud metadata), multicast, `0.0.0.0` | refused | refused |

Checked with Ollama 0.40.6 and `qwen3.5:4b`:

- **Turn thinking off** for short structured answers: this model spends thousands of tokens
  on it, which truncates the answer.
- The context is 4,096 tokens unless `OLLAMA_CONTEXT_LENGTH` says otherwise. Give the model
  the same `contextWindow`: Ollama cuts a longer request without an error, and the
  instructions go first. Vunlera refuses such a request, as long as `contextWindow` is true. The
  [Validation agent](#validation-agent) works better with 16,384, when the memory of the graphics card
  allows it.
- **A cloud model of Ollama is refused**, when it is registered: its requests leave the
  machine. `OLLAMA_NO_CLOUD=1` turns these models off in Ollama itself.
- The first call loads the model, which can outlast the 15 seconds of a connection test:
  test again.

In a container, `127.0.0.1` is the container itself, so `--profile ollama` starts the worker
with a relay, which listens there on port 11434 and hands over to the Ollama of the machine.
Another port of this machine has no relay. From `docker/`:

```bash
docker compose --profile ollama up -d --build worker ollama-relay
```

Leave `OLLAMA_HOST` alone: Ollama keeps listening on the machine only, and the relay
publishes no port. It needs Docker Desktop. In production, put Ollama behind an HTTPS
address with a certificate that the service trusts.

### Live tests

Every other test simulates the providers. These call a real one, with made-up data, on the
disposable database, under a budget of 5 cents a test: three small calls, the
[document review](#agent-runs), where each question of the model gets the answer that fits
it, then a finding read with the [tools](#tools). To compare models or prompts, see
[Evaluation](#evaluation). Put the key in `.env.live`, which git ignores:

```text
LIVE_LLM_PROVIDER=ANTHROPIC
LIVE_LLM_MODEL=claude-haiku-4-5
LIVE_LLM_API_KEY=
# For a local model:
# LIVE_LLM_PROVIDER=OPENAI
# LIVE_LLM_BASE_URL=http://127.0.0.1:11434/v1
# LIVE_LLM_THINKING=DISABLED
```

```bash
uv run --env-file .env.live pytest -s tests/integration/ai/test_live_provider.py \
  tests/integration/agent_harness/test_live_review.py tests/integration/tools/test_workflow.py \
  tests/integration/mcp/test_workflow.py
```

The [imports of an API](#descriptions-of-an-api), and the attack of what they find, also have a test
on a real ZAP, because a simulated one only repeats what we believe of it. It scans a small
application that listens on this machine.
Give it a ZAP of its own, never one in use: a scan erases its session.

```bash
docker run -d --name vunlera-test-zap -p 127.0.0.1:8095:8095 ghcr.io/zaproxy/zaproxy:stable \
  zap.sh -daemon -addonupdate -host 0.0.0.0 -port 8095 -config api.key=test-only \
  -config api.filexfer=true -config 'api.addrs.addr.name=.*' -config api.addrs.addr.regex=true
ZAP_LIVE_URL=http://127.0.0.1:8095 ZAP_LIVE_API_KEY=test-only ZAP_LIVE_SEES=host.docker.internal \
  uv run pytest -s tests/integration/scans/test_live_api_import.py
```

## OWASP ZAP

One instance, configured by an administrator through backend-next. Outside the
[scans](#scans), nothing attacks: the service reads the version, the installed add-ons, the scan rules and the scan
policies, and signs in to test applications (see
[Authentication profiles](#authentication-profiles)).

1. In ZAP, allow the API and worker to connect (*Options > API*).
2. In Vunlera, open OWASP ZAP, enter its address and API key, then check the connection.
   HTTP is available in development and sends the API key and test credentials in clear
   text. Production requires HTTPS with a certificate trusted by the client.
3. A change of address requires a new key. The service ignores environment proxies and
   does not follow redirects.

| Status                  | Meaning                                                      |
| ----------------------- | ------------------------------------------------------------ |
| `NOT_CONFIGURED`        | No settings yet                                              |
| `DISABLED`              | Switched off: ZAP is not called                              |
| `CONNECTED`             | ZAP accepts the key and has the essential add-ons            |
| `DEGRADED`              | ZAP accepts the key, but an essential add-on is missing or the list cannot be read |
| `AUTHENTICATION_FAILED` | ZAP answers but refuses the key                              |
| `UNREACHABLE`           | No connection, or ZAP refuses the address of this service    |
| `TIMEOUT`               | No answer within `timeoutSeconds` (1 to 10)                  |
| `UNKNOWN_ERROR`         | Something answers, but not like ZAP                          |

The status is null until the first check after a change of settings. ZAP closes the
connection without a word on a wrong key, so the check first calls its home page,
which needs none, to tell a refusal from an outage. `apiKeyRequired: false` warns that
ZAP obeys callers without a key.

`ai.zap_settings` holds one row: the address, the encrypted key and the last results.
When a check fails, the last version and add-ons stay, marked `stale`. A new address
forgets them and needs the key again, so the stored key never goes to another server.

### Add-ons

`POST /zap/add-ons/install` asks ZAP to install or update add-ons, in a worker. ZAP downloads
them from its own marketplace, so its machine needs the internet.

- Only the add-ons of `MANAGED` in `app/integrations/zap/capabilities.py`, and only when ZAP
  offers a version. `network` is not one of them: it restarts the server of the API.
- One installation at a time, never during a scan or a test, and no scan starts meanwhile.
- The end is judged on the versions that ZAP then has, not on what it answered. The rules and
  the policies are read again right after, so that no catalog stays out of date.
- ZAP reads its marketplace once, and keeps the answer until it restarts. A ZAP that runs for
  weeks may not know the last versions.
- **Beta and Alpha rules never run by themselves**, although the policies of ZAP turn them on as
  soon as they are installed. A scan runs one only when a user chose it, in `CUSTOM`. The passive
  rule 10112 still runs in a scan signed in with a browser, which needs it to find the session.

### Rules

`POST /zap/rules/sync` makes `ai.zap_rules` match the active and passive rules installed
in ZAP. ZAP says which rules exist. Their description, risk, solution and references come
from the source of <https://www.zaproxy.org/docs/alerts/>, which the service downloads
from `api.github.com` and `raw.githubusercontent.com`: it must reach both over HTTPS.

- One row per alert. The rule 10038 has the alerts `10038-1`, `10038-2`...: `plugin_id` is
  shared, `alert_ref` is unique. A rule without documentation has one row, named by ZAP.
- Everything is read first, then written in one transaction. After a failure of ZAP or
  GitHub the rules are as before, and `ai.zap_settings` keeps the reason.
- A rule that ZAP no longer has gets `unavailable_at` and stays, with the same ID.
- `updated_at` moves when the rule itself changes; `last_synced_at`, `zap_version` and
  `documentation_version` (a commit) move every time.
- The documentation is the latest one: it can be ahead of an old ZAP.
- GitHub allows 60 anonymous listings an hour and a synchronization uses two.

### Active scan policies

`POST /zap/policies/sync` makes `ai.zap_scan_policies` match the policies of ZAP, in the
same way: everything or nothing, one at a time, and a lost policy stays. It changes nothing
in ZAP. The rules must have been synchronized with the same ZAP before.

- `rules_config` only holds how the policy sets each rule: `plugin_id`, enabled, strength,
  threshold, dependencies. The rest is read from `ai.zap_rules`.
- ZAP only tells the names of its policies. `source` is deduced from the name and from the
  installed add-ons; `description` comes from the official documentation, or is null. A
  published policy keeps its name when someone edits it.
- `DEFAULT` as a strength or a threshold is the default of the policy, which the API of ZAP
  does not tell: `St-High-Th-Low` and `St-Low-Th-High` look the same.
- ZAP leaves out the rules that a policy names but that are not installed.

The status is worked out at each reading, in this order:

| Status         | Meaning                                                               |
| -------------- | --------------------------------------------------------------------- |
| `UNAVAILABLE`  | ZAP did not have the policy at the last synchronization               |
| `STALE`        | Since then, another address, version, add-on or rule was seen in ZAP  |
| `INCOMPATIBLE` | An enabled rule is missing from the catalog, or lacks a dependency    |
| `AVAILABLE`    | None of these                                                         |

Reading calls nobody, so a change of ZAP is noticed after a connection check or a
synchronization of the rules.

This optional test only reads from a real ZAP and from GitHub:

```bash
ZAP_LIVE_URL=http://... ZAP_LIVE_API_KEY=... uv run pytest -s tests/integration/zap/test_live_zap.py
```

## Authentication profiles

A profile says how ZAP signs in to a target, with which test account, and what proves
that it worked. A test runs in the worker, so **a Celery worker must be running**.

`ai.auth_profiles` holds the profiles, `ai.auth_profile_tests` their tests. Credentials
are encrypted, can only be replaced, and no response, log, address or queue holds them.

| Method        | How ZAP signs in                                                          |
| ------------- | ------------------------------------------------------------------------- |
| `BROWSER`     | Fills in the login page with Firefox. Needs `authhelper` and `selenium`   |
| `HTTP`        | Basic, Digest or NTLM, as the server asks                                 |
| `FORM`        | Posts a form. The session is held by cookies                              |
| `JSON`        | Posts JSON. Cookies, or a token of the answer (needs `authhelper`)        |
| `MANUAL`      | Uses the cookies of a session opened elsewhere                            |
| `AI_ASSISTED` | A model finds the steps once, then a script replays them. Also needs `zest` and `llm` |

One-time codes are not supported: ZAP can only be told about them in its own window. A
CAPTCHA or a second factor fails the test with `CHALLENGE`; nothing tries to bypass it.

### What a test does

1. Checks again what was authorized: the profile, the scope and the time. The
   authorization of backend-next lasts two minutes at most, and ends with the engagement.
2. Opens a new ZAP session, which erases the history. If somebody else has a context in
   ZAP, it stops there (`ZAP_IN_USE`): remove that context first.
3. Requests the proof page without an account. If the proof is already visible, the test
   is `INCONCLUSIVE`.
4. Signs in once, then requests the proof page as the user. A status 200 or the word of
   ZAP proves nothing: the expected text decides, and the identity when it is given.
5. Fails if ZAP reached any address outside the approved origins of the target.
6. Closes the session of the application when there is a logout address, and always
   starts a new ZAP session, which drops the passwords from its history (see
   [Limitations](#limitations)).

The status of an execution (`QUEUED`, `RUNNING`, `SUCCEEDED`, `FAILED`, `CANCELLED`,
`TIMED_OUT`) is not its verdict (`VERIFIED`, `FAILED`, `INCONCLUSIVE`). The status of a
profile is worked out at each reading: a verdict becomes `STALE` when the profile, the
scope or ZAP changes, and after 30 days. `VERIFIED` is about the configuration: no session
stays open.

A sign-in that has started cannot be interrupted, so a cancellation takes effect between
two steps. One test runs at a time, five per profile in 15 minutes.

**Give a logout address whenever the application has one.** The browser method of ZAP
keeps cookies until ZAP stops, even in a new session. With an application that renews its
sessions, a wrong password could then look right. The service replays the old cookie by
itself. If it still opens a session, which always happens when the application keeps its session
number after a sign-in, the test uses the logout address, checks that the cookie opens nothing
any more, and signs in once more. Otherwise it is `INCONCLUSIVE`
(`PREVIOUS_SESSION_ACTIVE`). Without a logout address, wait for that session to expire or
restart ZAP.

### Before the first test

Connect ZAP, start the worker and approve the target scope during an open testing period.
The API and worker use the origins sent by backend-next for each test. The login, proof
and logout URLs must match those origins. The capabilities endpoint reports missing add-ons
and checks whether ZAP supports file transfer for the assisted method.

Start ZAP with `-config insights.exitAuto=false` to prevent the insights add-on from
stopping ZAP after repeated sign-in failures.

### Limitations

- **Passwords in ZAP.** During a test, the password is readable in the history of ZAP and in
  its session files. The new session at the end removes both; it does not wipe the disk, the
  memory of ZAP or a backup of the machine. If ZAP or the worker stops halfway, or if the
  cleanup fails (`zapCleaned` is false), the password stays until the next test or until
  somebody starts a new session in ZAP. Use dedicated test accounts only.
- **NTLM** goes through the `HTTP` method like Basic and Digest, but was never tried against
  a real server.
- **TOTP** and other second factors are not supported.
- **Governance of the model.** ZAP calls it directly, outside the budgets, the limits and
  the usage log of this service. See below.
- **Network.** ZAP can follow links and redirects. Vunlera checks recorded requests
  after sign-in and rejects the result if ZAP reached an origin outside the scope.

### AI assisted

ZAP calls the model by itself. The provider and its key are configured in ZAP (*Options >
LLM*, or an automation plan with an `llm-config` job, followed by a new session). **These
calls are not governed by the budgets, the limits or the usage log of
[Language models](#language-models)**: set a limit at the provider.

The model receives the address, the title, the fields and an excerpt of the login pages,
the hint, and what the page shows after the sign-in. ZAP sends it placeholders instead of
the credentials, and a hint that holds one of them is refused.

A successful sign-in produces a Zest script. The service reads it, refuses anything but
opening the login page, typing, clicking and waiting, then replays it once in the same test
to verify it. **It is only used again once a person has approved it**; from then on no
model is called. Its SHA-256 is checked before each use, and a new login address or hint
forgets it.

This needs the file transfer of ZAP, which lets whoever holds its API key read and write
one directory. Vunlera checks availability with a read-only request for a
random, nonexistent file. Limit the transfer directory to scripts:

```text
-config api.filexfer=true
-config api.xferdir=/home/zap/.ZAP/scripts/scripts/authentication
```

### Authentication lab

`tests/support/login_app.py` is an application with every kind of sign-in, and plays the
model too. In a Docker network without Internet, next to a ZAP image that has the `llm`
add-on:

```bash
docker network create --internal authlab
docker run -d --name authlab-app --network authlab --network-alias app.lab \
  --network-alias outside.lab -v "$PWD/tests/support/login_app.py:/app.py:ro" \
  python:3.13-alpine python -u /app.py 8000
# Start ZAP in the same network, with an LLM provider at http://app.lab:8000/v1, then:
AUTH_LAB_ZAP_URL=http://127.0.0.1:8080 AUTH_LAB_ZAP_KEY=... \
  uv run pytest tests/integration/auth_profiles/test_live_authentication.py
```

Checked with ZAP 2.17.1, `authhelper` 0.45.0 and `llm` 0.3.0. NTLM was not.

## Scans

`ai.scans` holds the scans of the targets: what was chosen, and once validated what runs.
Validating one does not call ZAP: the checks use what the last connection check and
synchronizations stored. Starting one does: see [Running a scan](#running-a-scan).

| Type        | Spiders           | Passive scan | Active scan | Can be validated |
| ----------- | ----------------- | ------------ | ----------- | ---------------- |
| `DISCOVERY` | HTML and browser  | No           | No          | Yes              |
| `BASELINE`  | HTML and browser  | Yes          | No          | Yes              |
| `ACTIVE`    | HTML and browser  | No           | Yes         | With a policy    |
| `FULL`      | HTML and browser  | Yes          | Yes         | With a policy    |

Any type can run signed in: `authProfileId` is an option, not another type. See
[Active scans](#active-scans) and [Signed-in scans](#signed-in-scans).

| Preset     | What it does                                                                |
| ---------- | --------------------------------------------------------------------------- |
| `FAST`     | Traditional spider only, 2 minutes, depth 2, attack of 10 minutes           |
| `BALANCED` | Traditional and client spiders, 5 minutes each, depth 5, attack of 30 minutes |
| `CUSTOM`   | `BALANCED`, except what `customization` changes                             |

- **One source.** Presets, limits and types are in `app/modules/scans/configuration.py`.
  `GET /scans/options` gives them to the clients, which must not copy them.
- **Effective configuration** = preset, then customization, then safeguards: in scope only,
  browser requests out of the scope blocked (`STRICT`), no form sent by the traditional
  spider, logout links avoided. No request can hold a safeguard. A browser spider may still
  submit a form.
- **Validation** stores that configuration as JSONB with its SHA-256. It names the
  policy and the authentication profile, never their credentials. Later changes of a
  preset, a policy or a profile do not change it.
- **Refused at validation**: ZAP not connected, a missing add-on, a rule that is not in the
  catalog, a policy that is not `AVAILABLE` or that uses the strength `INSANE`, a profile
  that is not `VERIFIED` or whose pages are out of the scope.
- **Availability.** `GET /scans/options` gives each type a `blocker`: a code of `ScanBlocker`,
  the first thing to fix, or null. See `app/modules/scans/availability.py`. It informs the
  screens and allows nothing: the validation, the start and the worker check again.
- **Notices** prevent nothing: they tell what the user did not ask for.
- `max_wait_minutes` is a limit of Vunlera, not a setting of ZAP. The browser is always
  `firefox-headless`; ZAP cannot tell whether it is installed.
- The AJAX spider is off in `FAST` and `BALANCED`: a `CUSTOM` scan turns it on.

- **Automatic analysis.** `autoAnalysis` is null by default: nothing is analysed without being asked
  for. `{"maxFindings": 20}` or `{"maxFindings": null}`, for all, makes the
  [Validation Agent](#validation-agent) analyse what the scan found. It changes nothing for ZAP, so it
  is not in the frozen configuration. `DISCOVERY` reports no alert, and refuses it.

### Running a scan

`POST /scans/{id}/start` queues a `READY` scan, once: prepare another one to run it again.
A Celery worker drives ZAP through its REST API, and PostgreSQL is the only place that
knows the state.

| Status                                     | Meaning                                        |
| ------------------------------------------ | ---------------------------------------------- |
| `QUEUED`, `RUNNING`                        | `step` and `progress` say where it is          |
| `CANCEL_REQUESTED`                         | Until ZAP confirms that it stopped             |
| `COMPLETED`, `CANCELLED`                   | Ended, or stopped by somebody                  |
| `TIMEOUT`                                  | The analysis did not end in time               |
| `FAILED`                                   | `error` says why                               |

The scope is the authorisation: the worker checks again the SHA-256 of the configuration, the
scope and the end of the engagement, and ZAP refuses what is outside its context.

- **One at a time.** Scans and sign-in tests share one lock on ZAP. A ZAP where somebody
  else has a context is left alone (`ZAP_IN_USE`). Its history is erased.
- **Order.** Client spider, AJAX spider, [description of the API](#descriptions-of-an-api),
  traditional spider: the first to find a page is its `source`. The AJAX spider stays in the context, avoids the logout links, and loses its two
  default exceptions, which let it load any `.js` or `.css` file of any host.
- **Cleaning.** The settings of ZAP that belong to the whole instance are written down in
  `ai.zap_settings` before they change, and put back after success, failure or cancellation.
  While that is not confirmed, the next use of ZAP cleans it first, or is refused.
- **Patience.** While it follows ZAP, a scan asks again for about three minutes when ZAP is too
  busy to answer, hangs up or fails on a question. It also insists when it stops ZAP and when
  it reads the results. It never repeats an action that starts something. `summary.retries`
  counts the questions asked again, and the log says why (`scan.retry`, `zap.retry`).
- **Partial results are kept**, and `summary.partial` says so. `partial: false` means that
  every step ended, not that the application was fully covered.
- **Results.** At most 5,000 resources and 5,000 alerts, the risk and confidence as ZAP gave
  them. Secrets in addresses and evidence are masked by patterns: use test accounts only.

Known limits:

- The browser spiders may submit forms: ZAP has no option that prevents it. What the client
  spider finds has neither a method nor a status, and its time limit does not count the pages
  already open.
- The AJAX spider tells no percentage. ZAP says that it is `stopped` as soon as it is asked to
  stop, while its browsers still work: Vunlera asks ZAP to start one without an address, which
  starts nothing and is refused with `scan_in_progress` until the previous one has ended.
- A lost worker leaves the list of the addresses empty. The scan becomes `FAILED`
  (`WORKER_LOST`) after three minutes without news, and is never started again by itself. As
  soon as a worker is there, the task `zap.recover` stops ZAP, saves the alerts with their
  exchanges, and puts ZAP back in order. Without any worker, ZAP goes on until its own limits.
- ZAP does not say whether its passive scanner was on: it is left on.
- A passive rule of ZAP (10112) finds the session of a browser. A signed-in scan with a browser
  method runs it even when its type analyses nothing, or when the rule was set to `OFF`. Its
  alerts are then left out of the results.

### Descriptions of an API

A spider does not find an API that no page calls. `apiImport` gives ZAP its description, so that
the analysis and the attack cover it, with any type of scan.

| Format    | Source               | Writes                              | Signed in |
| --------- | -------------------- | ----------------------------------- | --------- |
| `OPENAPI` | An address or a file | Left out, unless `allowWrites`      | Yes       |
| `GRAPHQL` | The address of the API | `allowWrites` is required         | No        |
| `SOAP`    | An address or a file | `allowWrites` is required           | No        |

- **Nothing outside the scope.** ZAP calls everything that a description names, whatever its
  mode and its context say. So Vunlera reads it first, puts the address of the target in the place
  of its servers, and only gives ZAP what it may call. The others are left out: `OUT_OF_SCOPE`,
  `WRITES`, `SIGNS_OUT` (a logout), `UNREADABLE` (a path or a definition that cannot be
  resolved) or `TOO_MANY` (more than 500, or 100 for SOAP).
- **Writes.** Only `GET`, `HEAD` and `OPTIONS` count as reads. GraphQL and SOAP do not tell a read
  from a write, so a scan needs `allowWrites` to call them: ZAP may send mutations.
- **Addresses.** ZAP asks for the description when the scan starts, as anybody and without
  following a redirection. It must be inside the scope and answer 200.
- **Files.** `POST /scans/api-descriptions` takes OpenAPI 2 or 3 in JSON or YAML, or a WSDL, of at
  most 5 MB. What was read is stored with its SHA-256, and a scan that finds another content is
  refused. Nothing that a file refers to is fetched, and a `DOCTYPE` is refused. GraphQL takes an
  address only: ZAP records nothing of an API that a file describes.
- **When.** After the browsers, because a signed-in scan closes the session of ZAP between the
  two. OpenAPI goes by groups of 25 operations, so that a cancellation waits for one group only.
- **Needs the file transfer of ZAP** for OpenAPI and SOAP: `-config api.filexfer=true`. It is off
  by default. Without it, the scan stops at once with `API_IMPORT_FAILED`. It lets whoever holds
  the key of ZAP read and write one folder, which can be that of the
  [sign-in scripts](#ai-assisted).
- `summary.apiImport` counts the operations and the requests, and its `problem` tells why an
  import failed. `API_PARTLY_IMPORTED` means that ZAP refused a part of the description.

Known limits:

- ZAP follows every redirection during an import. Vunlera reads the history of ZAP right after: a
  request that left the scope stops the scan (`OUT_OF_SCOPE`), but it was already sent.
- ZAP cannot stop an import. A group that does not end in ten minutes gives
  `STOP_NOT_CONFIRMED`.
- ZAP always answers that a SOAP import worked. Only its history tells what it did.
- The values that ZAP sends are its own, except the examples of the description.

### Active scans

An active scan attacks: only the approved scope and the testing period protect the
application. The spiders run first, with a browser except in `FAST`, then ZAP attacks what they found with the rules of one
policy.

- **The policies of ZAP are never changed.** A scan checks that the rules it takes from the policy
  are still those of the validation (`POLICY_CHANGED`), then attacks with a temporary copy,
  `vunlera-scan-<id>`, that it reads again before the attack (`POLICY_NOT_WRITTEN` when ZAP kept
  something else) and removes at the end. Only the rules that run count, without those that the
  user set: ZAP changes others by itself. Once restarted, it adds the rule of a script of the
  OpenAPI add-on, 100043, to all its policies, enabled at the first reading and disabled at the
  next ones. A policy that differs is read up to four times, and the log says which rules and
  settings differ (`scan.policy_differs`).
- In the copy, a rule set to `DEFAULT` gets `MEDIUM`: ZAP does not tell the default of a
  policy, which can be `INSANE`. A notice says how many rules.
- **Settings**: duration, duration of a rule, threads, alerts, requests per second, where to
  attack, body formats, excluded parameters, anti-CSRF tokens, and the strength and threshold
  of all rules or of each one. See `app/modules/scans/active_settings.py`.
- The requests per second need the add-on `network`, and hold for every request of ZAP.
- Some rules ask the application to call a server back: see [Callbacks](#callbacks). After the
  attack, the scan waits a little for the late calls, only when it asked for some.
  `summary.callbacks` tells which service it used, and how many calls were asked for and arrived.
- `summary.attack` counts the requests and the rules. `ACTIVE_RULES_SKIPPED` means that ZAP
  gave up some rules, `NOTHING_ATTACKED` that it sent nothing.
- `attackRules` tells what became of each rule at the end, for a stopped or failed scan too:
  `COMPLETED`, `SKIPPED` with the reason of ZAP, `INTERRUPTED` or `NOT_STARTED`. Only a
  completed rule was fully tested. It is null for the scans that ended before it existed.
- ZAP only attacks addresses inside the scope, on the allowed origins. Some rules, such as the
  search for hidden files, also build their own addresses on the same host: they can reach a
  path outside `includePaths`, or an excluded one. Turn these rules off when it matters.

### Callbacks

Some weaknesses only show when the application calls a server (OAST, for out-of-band testing).
An ADMIN chooses that server with `PUT /zap/callbacks`. A scan reads the choice when it starts.

| Service   | Server                         | What it needs                             |
| --------- | ------------------------------ | ----------------------------------------- |
| `OFF`     | None is prepared               |                                           |
| `PRIVATE` | That of ZAP. The default       | An address and a port of ZAP that the application can call |
| `PUBLIC`  | An Interactsh server, in HTTPS | Its address, and its token if it wants one |

What each rule can do, from the sources of ZAP 2.17 and of the add-on `oast` 0.27:

| Rule                                              | `PRIVATE` | `PUBLIC` |
| ------------------------------------------------- | --------- | -------- |
| XXE (90023), blind SSTI (90036)                   | Yes       | Yes      |
| SSRF (40046), out-of-band XSS (40031), both Beta  | Yes       | Yes      |
| Log4Shell (40043), Text4Shell (40047, Beta)       | No        | Yes      |

- The last two send nothing to the server of ZAP: their attack is not made for it. Vunlera does
  not give it to them, because ZAP would run them for nothing and call them complete. They are
  then `SKIPPED`, and the preview of the scan says so.
- `problem` tells why the choice cannot be used yet: `ADDRESS_MISSING` or `ADD_ON_MISSING`. The
  scans still run, and the preview names the rules that may find nothing.
- With `PUBLIC`, whoever runs the server sees the calls: the address of the application, and what
  it sends. The token is encrypted here, never returned, and stored in clear by ZAP.
- The address, the port and the server stay in ZAP after a scan, because its API cannot empty
  them. The choice of the service for the rules is put back.
- ZAP keeps asking the first Interactsh server that it used until it restarts. Restart it after a
  change of server or of token.
- With `OFF`, the first two lines of the table still send their attacks with the default address
  of ZAP: it has no setting to prevent it.
- ZAP does not say whether its port could be opened. A call that does not arrive proves nothing:
  the application may be safe, or unable to reach the server.

### Signed-in scans

- Before anything else, the proof page of the profile must refuse an anonymous visitor, and
  its login page must not lead out of the scope.
- ZAP signs in, then the proof page must show the expected text and the expected identity.
  A status 200 proves nothing. Otherwise: `SIGN_IN_FAILED`, and nothing is explored.
- The client spider only follows what is new to ZAP, and ZAP writes there what its own browser
  shows while it signs in. So, once proven, the session is closed and ZAP starts again from
  nothing: the browsers of the spider sign in by themselves, first, then the scan opens a
  session for the rest. The application sees three sign-ins or more.
- The session is checked every minute and at the end, except while the browsers explore. ZAP signs in again by itself, and the
  scan does once more, at most five times. An application that does not answer, or
  answers 5xx, has not lost the session: the scan waits for it for about three minutes. When it cannot: `SESSION_LOST`, and the partial
  results are kept.
- ZAP can only sign in its browsers with the methods `BROWSER` and `AI_ASSISTED`. With any
  other one, the client and AJAX spiders are off, because they could explore as anybody.
- `AI_ASSISTED` only uses the approved script. No scan calls a language model. The script needs
  the file transfer of ZAP, like the tests of the profile.
- At the end the scan signs out, when the profile has a logout address, and erases the context,
  the script and the history. The password and the cookies are masked in the results.
- ZAP keeps the cookies of a session until it restarts, has no call to interrupt a sign-in
  (a cancellation can wait two minutes) nor to close a `geckodriver` that stayed open, and
  cannot delete a script file: it is emptied.

### Imported reports

`POST /scans/import` keeps the report *Traditional JSON* of a ZAP that ran elsewhere, as a
`COMPLETED` scan with `importedAt`. Only the alerts inside the approved scope are kept, with
the same masks and the same maximum. The type is deduced from the rules. A report may be
10 MiB (`SCAN_REPORT_MAX_BYTES`), more than any other request. The scan ends at the date of the
report, or at the import when the report has no valid one. *Traditional JSON with Requests and
Responses* also gives the [evidence](#evidence) of its findings.

## Findings

A scan and an import store **alerts**, as ZAP raised them. Each alert is then attached to one
**finding**: one thing to look at, however many alerts and scans are behind it. The attachment
is an **occurrence**. A finding is not a confirmed vulnerability, the confidence is the one of
ZAP, and nothing is ever marked as fixed because a scan did not see it.

| Table                 | Holds                                                               |
| --------------------- | ------------------------------------------------------------------- |
| `findings`            | Identity, the most serious values ZAP gave, first and last dates     |
| `finding_occurrences` | Alert → finding. The scan, the address and the date are those of the alert |
| `finding_evidence`    | Request and answer behind an alert, short and masked                 |

Counts, scans, addresses, `NEW` (one scan) and `RECURRING` (several) are read from the
occurrences, and the documentation of a rule from `zap_rules`: none is stored twice.

### When two alerts are the same finding

In the same target, for the same `alertRef`:

| Alert of                                             | Same                                    |
| ---------------------------------------------------- | --------------------------------------- |
| A passive rule that ZAP marks `SYSTEMIC` (headers…)  | Origin and parameter                    |
| Any other rule                                       | Origin, path, method and parameter      |

`CSP not set` on 40 pages is one finding. The same injection in `q` and in `sort` is two.
Without a parameter, the names of the query count too. Values, evidence, severity and
confidence never do. The rule is in `app/modules/findings/fingerprint.py`, with its version: to
change it, every stored fingerprint has to be computed again.

Limits, all on the side of keeping two findings apart:

- `/users/1` and `/users/2` are two pages. A site served by two names is two origins.
- A report of an old ZAP has no `alertRef`: its findings do not meet those of a recent one.
- A part of an address that was masked is the same for everybody: `/reset/***`.

The opposite can happen for a systemic rule: two forms without a CSRF token are one finding of
the site, with two occurrences.

### Lifecycle

- The results of a scan are committed first. A failure of the findings is logged as
  `findings.not_linked`, and the command below repairs it.
- One scan of a target is attached at a time, and the unique constraints have the last word: a
  scan that is processed twice changes nothing.
- A scan cannot be erased while a finding refers to its alerts. Only the permanent deletion of
  the target or of the project erases both.

### Evidence

What ZAP wrote in an alert (`evidence`, `attack`, `details`) stays in the alert. The request and
the answer behind it are read in the history of ZAP at the end of a scan, right before the
session is erased, or in an imported report. **Nothing is sent to the application, and nothing
is replayed.** See `app/modules/findings/evidence.py` and `collecting.py`.

- `OBSERVED` is the exchange that raised the alert. For an active rule, `ORIGINAL` is the
  request that the attack started from: comparing the two answers helps to judge the alert. A
  report does not have it, nor the date and the duration.
- In each scan, every attack of a finding has its exchange, and three alerts of a finding that a
  passive rule raised. One that ZAP lost, or that is outside the scope, is replaced by another.
  First one alert of each finding, then the most serious ones, up to 1,000 alerts.
- The alerts are stored first, then the exchanges as they are read. **ZAP is only cleaned once
  they were read again in PostgreSQL**, and match their hash.
- A question without an answer is asked again. After 2.5 minutes of silence, ten minutes of
  reading or the loss of the worker, the results stay in ZAP. `zap.recover`, or the next scan,
  reads what is missing before it cleans ZAP; after three tries, the scan says
  `RESULTS_NOT_COLLECTED`. Until then, ZAP refuses the other uses.
- **Kept**: the headers (8,000 characters), and each body up to 32,000 characters. Of a longer
  one: its beginning, and what is around the evidence, the attack, and what differs between the
  attack and the request it started from. A line tells each part that is left out, `truncated`
  and `response_length` the rest. A body that is not a text is only measured.
- **Masked before it is written** (`app/modules/scans/exchanges.py`): the values of the cookies
  and of the headers of authentication, the password of the account that was signed in, and in
  the bodies the fields whose name says so, the tokens, the e-mails and the long numbers. A
  session ID that a passive rule quotes alone is hidden in the alert too. What
  cannot be read is not kept. No mask recognises every secret, and names or addresses of people
  stay: scan with test accounts and test data.
- **SHA-256**: each exchange has the hash of what is kept, with its alert. It is computed again
  at each reading, and `intact` tells whether they agree. It finds an accident or a careless
  change, not somebody who can write in the database.
- A mask can also hide what an alert is about, such as a token that leaked.
- The scans that ended before this existed have no exchange, and never will: ZAP forgot them.
- It is erased with its alert, by the permanent deletion of the target or of the project.

`GET /findings/{id}/evidence` lists the alerts that show something, `COMPLETE` (with an exchange)
then `PARTIAL` (only what ZAP wrote), of all the scans, of one (`scanId`) or of one occurrence
(`alertId`). An empty list means that ZAP left nothing. For a person or for a model, these texts
were **written by the application that is tested**: they are data, and never instructions.

The search and the statistics take `evidence`: `COMPLETE`, `PARTIAL` or `NONE`, the best that one
alert of the finding has, whatever the scan. `NONE` does not make a false positive.

### Alerts that have no finding yet

```bash
uv run python -m app.modules.findings.backfill            # counts, and writes nothing
uv run python -m app.modules.findings.backfill --apply
```

It reads the alerts and never changes them. Each scan is one transaction, so it can be stopped
and run again. In Docker:
`docker exec vunlera_worker sh /worker.sh python -m app.modules.findings.backfill`.

## Agent runs

`app/modules/agent_harness/` runs a [LangGraph](https://docs.langchain.com/oss/python/langgraph/overview)
workflow in the worker: bounded, resumable after a crash, and able to wait for a person.

| Workflow             | What it does                                                               |
| -------------------- | -------------------------------------------------------------------------- |
| `FINDING_VALIDATION` | Proposes a verdict on one finding: see [Validation agent](#validation-agent) |
| `DOCUMENT_REVIEW`    | Summarises invented sample documents, to prove the harness                 |

Both are refused when `APP_ENV=production`: the first one until [this is
solved](#before-a-workflow-uses-them-in-production), the second one for good.

```text
QUEUED ──> RUNNING ──> COMPLETED | FAILED | TIMEOUT
  ^           │
  │           v
  └─ answer ─ WAITING_FOR_REVIEW ──> TIMEOUT      Any of these three ──> CANCELLED
```

| Route                             | Effect                                                    |
| --------------------------------- | --------------------------------------------------------- |
| `POST /agent-runs`                | `{id, workflow, parameters}`; 202, and 409 when it exists |
| `GET /agent-runs/{id}`            | Status, question to a person, result                      |
| `POST /agent-runs/{id}/resume`    | `{reviewId, answer}`; the first answer wins               |
| `POST /agent-runs/{id}/cancel`    | At once; 409 when the run has ended                       |
| `DELETE /agent-runs`              | Erases the runs of the project of the token               |

They are internal. backend-next only calls the last one, before it deletes a project for good. A
run is only found with a token for its own project.

### Limits

`AGENT_MAX_STEPS`, `AGENT_MAX_LLM_CALLS`, `AGENT_TIMEOUT_SECONDS` and `AGENT_MAX_OUTPUT_TOKENS`
hold for one run, on top of its profile and of the AI policy: the lowest limit wins. A workflow may
have `limits` of its own in the code, which replace these four: the Validation Agent has. The steps and
the calls are counted from the start of the run, whatever the crashes and the answers. The time, and
the uses of a [tool](#tools) in `AGENT_MAX_TOOL_CALLS`, are counted each time it runs. A call is a
request sent to a provider, so the retries and the fallback count. Only `LlmService` retries a call:
neither LangGraph nor Celery does.

### State and recovery

| Table                                                  | Content                                |
| ------------------------------------------------------ | -------------------------------------- |
| `agent_runs`                                           | Status, question, result, error code, who answered last |
| `agent_memories`                                       | What a run leaves to the next ones: see [Memory](#memory) |
| `checkpoints`, `checkpoint_blobs`, `checkpoint_writes` | LangGraph: the state after each step   |
| `checkpoint_migrations`                                | LangGraph: the version of these tables |

- A worker holds a PostgreSQL lock on its run, on the connection that writes the checkpoints. A
  second delivery finds the lock taken and does nothing. A dead worker loses the lock, and the next
  one goes on after the last step that was written, three times at most.
- Runs are recovered when a worker starts, and when it loses one of its processes.
- The checkpoints hold the document and the answers of the model. They are deleted with the end of
  the run. A question that nobody answers in seven days ends as `TIMEOUT`, at the next start of a
  worker.
- A worker that dies during a call cannot know whether the provider answered. The call is made
  again and may be paid twice. Both count in the limit and in the budget.
- Cancelling does not interrupt a call already sent. Its answer is dropped.
- The permanent deletion of a project erases its runs, whatever their status, and their
  checkpoints and their memory. A worker that is busy with one stops before the next step. `ai_usage_logs` keeps
  what they spent, and backend-next keeps its audit trail.

### Adding a workflow

1. Write its graph in `workflows/`, following the rules in `workflow.py`, with its parameters, its
   result and the answers that it accepts from a person.
2. Add its name to `WorkflowName`, and the workflow to `workflows/__init__.py`.
3. Name the [tools](#tools) that it uses in `tools`, and their permissions in `permissions`. It has
   none by default.
4. Ask the model with a [`Context`](#context). Never write data in its `task`.
5. Return in `memories` what the next runs should know, if anything: see [Memory](#memory).
6. Write in `record` a result that needs a table of its own, if any. It runs in the transaction that
   ends the run or makes it wait for a person, so twice for one run.
7. Raise `version` with every later change of the graph, of its state, of its answers or of a tool.

**Versions.** One version of each workflow exists at a time, the one in the code, and a run only goes
on with the version it started with. After a new version:

| Run                    | What happens                                                                 |
| ---------------------- | ---------------------------------------------------------------------------- |
| Ended                  | Nothing: its result stays readable                                           |
| Waiting for a person   | Its question can be read, an answer gets 409: cancel it and start another one |
| Queued, or interrupted | `FAILED` with `WORKFLOW_CHANGED`, without a call to a model                  |

A changed [skill](#skills) needs no new version: the run ends with `SKILL_CHANGED` when it needs it.

Nothing converts a run to the new version. So let the runs end before a deployment, and deploy the
API and the worker together: a run created by one and taken by the other, at another version, fails
the same way. Nothing detects a change whose `version` was not raised.

**Upgrading LangGraph** may change its tables. `setup()` is never called, because the application
cannot create a table: `test_our_migration_creates_what_langgraph_expects` then fails, and a new
migration has to follow the `MIGRATIONS` list of `langgraph-checkpoint-postgres`.

## Skills

A skill is a set of instructions that a workflow gives to a model, in the
[Agent Skills](https://agentskills.io/specification) format:
`app/modules/skills/definitions/<name>/SKILL.md`. It is text of the repository, reviewed like code.
It runs nothing and grants nothing.

| Skill                  | For                                                      | Used by           |
| ---------------------- | -------------------------------------------------------- | ----------------- |
| `document-review`      | Find what is missing or contradictory, then summarise    | `DOCUMENT_REVIEW` |
| `security-headers-review`, `cookie-security-review`, `information-disclosure-review`, `mixed-content-review`, `cors-configuration-review`, `sql-injection-review`, `cross-site-scripting-review`, `access-control-review`, `ssrf-review` | Read the evidence of one family of findings | `FINDING_VALIDATION`, one per run |
| `evidence-quality`     | Judge how complete and traceable records are             | Nothing yet       |
| `remediation-writing`  | Explain the fix of an approved issue                     | Nothing yet       |
| `report-summarization` | Shorten a report for a technical or an executive reader  | Nothing yet       |

```bash
uv run python -m app.modules.skills validate       # exit code 1 when one is invalid
uv run python -m app.modules.skills list [--json]  # versions, sizes, fingerprints
```

Neither needs a service or a setting. The Docker build runs the first one.

```markdown
---
name: document-review            # the name of its directory
description: What it does. When to use it.
metadata:
  version: "1.0.0"               # semantic version, quoted
  category: "document-analysis"
  owner: "vunlera"
---
# Objective
...
```

- **Loaded late.** The first run of a worker reads and validates every skill, and keeps only their
  metadata. The instructions of one skill are read when a workflow asks the model with it, and no
  other skill is in the request. The workflow names its skill in the code: no model chooses one.
- **Same instructions until the end.** The state, the result and the logs of a run hold the name,
  the version and the SHA-256 of its skill, never its text. A run that finds another version or
  another content ends with `SKILL_CHANGED`, without a call to a model, even if nobody raised the
  version. That includes a run whose question was just answered: let the runs end before a
  deployment.
- **Never cut.** A skill is always in the request as a whole: see [Context](#context).
- **Checked.** A header of 2,048 bytes and instructions of 8,192 bytes at most, UTF-8, no unknown or
  repeated field. Links, other files, code fences and URLs are refused. One invalid skill makes the
  registry refuse to start: the runs end with `SKILL_INVALID`.

**Stricter than the standard.** It advises readers to accept imperfect skills. These are ours, so a
mistake is an error. `metadata` is required with these three keys, `allowed-tools` is refused, and
so are `scripts/`, `references/` and `assets/`: nothing here could use them yet.

To change a skill, edit it, raise its `version`, then run `validate` and the live tests: the
answers of a small model change with a few words.

## Tools

A tool lets a workflow read what this service stores about the project of its run.
`app/modules/tools/` is the only way to it.

| Tool               | Input                  | Returns                                                                 | Permission               |
| ------------------ | ---------------------- | ----------------------------------------------------------------------- | ------------------------ |
| `project.overview` | Nothing                | Counts of targets scanned, scans, findings by severity                  | `PROJECT_READ`           |
| `finding.list`     | `severities`, `limit`  | The 20 most serious at most: title, severity, confidence, CWE, page     | `FINDINGS_READ`          |
| `finding.get`      | `findingId`            | The same with the parameter, the dates, the review and the remediation  | `FINDINGS_READ`          |
| `finding.occurrences` | `findingId`         | The 10 latest at most: page, date, and how the scan was set up          | `FINDINGS_READ`          |
| `finding.rule`     | `findingId`            | The documentation of the ZAP rule, from the catalog                     | `FINDINGS_READ`          |
| `finding.evidence` | `findingId`            | For 5 alerts at most: status, length, SHA-256, intact or not            | `EVIDENCE_METADATA_READ` |
| `evidence.alerts`  | `findingId`            | For 5 alerts at most: what ZAP quoted, and whether an exchange is kept  | `EVIDENCE_READ`          |
| `evidence.exchange` | `findingId`, `alertId` | What ZAP quoted, with extracts of the stored request and answer: the headers, and 4,000 characters of each body, chosen as for what is stored | `EVIDENCE_READ` |
| `memory.search`    | `findingId`, or null   | What earlier runs left: see [Memory](#memory)                           | `MEMORY_READ`            |
| `knowledge.search` | `query`, `cweId`, `limit` | 6 extracts of public documents at most: see [Knowledge](#knowledge)  | `KNOWLEDGE_READ`         |

`knowledge.search` is the only one that asks other services, Qdrant and the embedding model: it does
so in `prepare`, before the transaction, so that no connection to PostgreSQL waits for them.

The severity and the confidence are those of ZAP: no tool returns a verdict. **Only the two tools of
`EVIDENCE_READ` return what the application wrote**, already masked, and say when an extract was cut or
when what is stored is not what was collected. To check the SHA-256, `finding.evidence` reads the
messages in the memory of the worker, and drops them.

```python
found = await runtime.context.tools.call(FINDING_GET, {"findingId": state.finding_id})
found.data.severity  # typed, to decide in the code
found.as_block()  # for the context of a question to a model
```

### What the gateway enforces

- **Nothing by default.** The tool has to be registered, in the `tools` of the workflow, and its
  permission in `permissions`. Both are code. A skill, a model or a request cannot add one, and no
  model is told that tools exist.
- **One project.** It comes from the run, never from an argument, and every query filters on it. The
  finding of another project gets the same answer as one that does not exist.
- **Read only.** PostgreSQL refuses any write in the transaction of a tool. The tables of
  backend-next are out of reach, as everywhere in this service.
- **Strict.** No unknown field and no converted value, in the input and in the output. A result that
  is too large is refused, never cut.
- **Bounded.** Each tool has a time limit, and PostgreSQL stops with it. Before it reads, the run has
  to be `RUNNING` still. A cancelled worker stops at once.
- **Quiet.** The logs hold the name, the version, the duration, the size and the error code. They
  never hold an argument or a result.

A failure ends the run with its `TOOL_` code, unless the workflow handles it. A lost database is not
a failure of the tool: the run is delivered again.

### A result is not trusted

The tested application chose a part of it, such as a page or a parameter. The model reads it in
ASCII JSON without `<` or `>`, so that it cannot leave its element. That does not stop a model from
believing it, so the rest does not depend on the model:

- the code chooses the tools and their arguments. The model of an agent may say what to read next, in
  a closed list that the code maps to its tools: it never writes the name of a tool, an identifier or
  an argument;
- a result only has typed fields of a limited size, whose secrets are masked again here;
- the answer of the model has a strict schema, without a field for an order;
- no tool can write, call an address that an argument gives, or run a command.

An answer may still repeat a lie: a person has to read it before anything relies on it.

### Before a workflow uses them in production

`find_workflow` refuses, when `APP_ENV=production`, every workflow that has tools. **Deleted targets
are the reason.** backend-next hides the findings of a target or of a project in its trash, and this
service does not know that they were deleted: a tool would still return them. To remove this limit:

1. backend-next checks the user and gives the run the list of targets that this user can read.
2. The run records it, and the queries of the tools filter on it besides the project.
3. A target that is deleted or taken away during the run has to stop it, or to leave its list.

Until then no route of backend-next starts a run.

### Adding a tool

1. Write its input, its output and its function in `catalog.py`, and add it to `REGISTRY`. Filter
   every query on the project.
2. Return as little as possible. What the application or an attacker wrote needs `EVIDENCE_READ`.
3. Raise its `version` with any change of its input or output, and that of the workflows that use it.
   `test_a_changed_contract_has_a_new_version` fails otherwise.

## MCP documents

A workflow can read documents from a server of the
[Model Context Protocol](https://modelcontextprotocol.io/specification/2026-07-28), such as an
internal guide. `app/modules/mcp/` is the only way to it. **No server is approved yet**: the catalog
is empty, and no workflow of the product reads a document.

```python
read = await runtime.context.documents.read(GUIDE)  # a `Document` of the catalog
read.data.sha256  # to keep in the state, instead of the text
read.data.reviewed  # whether it is the very text that a person reviewed
read.as_block()  # for the context of a question to a model
```

### What is approved, and where

- **The code approves.** `catalog.py` lists each document: its name, its server, its exact URI, its
  type, its largest size, its classification, and whether it may change. A change of this list is a
  review.
- **The environment gives the address.** `MCP_SERVER_URLS=name=https://host/mcp`. The API and the
  worker do not start with a name that the code does not know, or with an address that is refused:
  HTTPS is required, except on this machine or its network outside production. A server without an
  address is off.
- **The workflow declares.** `documents` holds the names that it reads, and is empty by default.

Nobody registers a server through the API, a skill or a model.

### What is enforced

- **Only the URI leaves.** Nothing about the run, its project or its findings is sent.
- **Only the approved document comes back.** One text, with the same URI and the same type. Tools,
  prompts, templates, subscriptions and the questions of a server are never used. Its titles,
  descriptions and instructions are dropped.
- **Bounded.** 10 seconds from the connection to the end, 512 KB for an answer, and the size of the
  document. A document that is too large is refused, never cut. A read counts in
  `AGENT_MAX_TOOL_CALLS`, and a stopped run asks nothing.
- **One address.** Every redirect is refused, and the proxies of the machine are ignored.
- **Quiet.** The logs hold the name, the size, the SHA-256, the duration and the error code. They
  never hold the text, the URI or the address. The logs of the SDK are off, since they would.

The text is not trusted, as [the result of a tool](#a-result-is-not-trusted): it is written the same
way, its secrets are masked, and it may still lie.

### Fixed and dynamic documents

Whoever approves a document says which one it is: `sha256` has no default.

|                    | Fixed                                    | Dynamic                              |
| ------------------ | ---------------------------------------- | ------------------------------------ |
| `sha256`           | That of the reviewed text                | `None`                               |
| What was reviewed  | The text                                 | Its source: who writes it            |
| When it changes    | `MCP_CHANGED`, until a new review        | It is read, and the logs show its SHA-256 |
| `reviewed`         | `True`                                   | `False`, whatever its server says    |

The SHA-256 is that of the UTF-8 text as the server sends it, before the masking. Prefer a fixed
document. Neither kind gives a right or an order: `reviewed` says who read the text, not that it is
safe to obey.

A failure ends the run with its `MCP_` code, unless the workflow handles it.

### Checking the servers

```bash
uv run python -m app.modules.mcp
```

It reads each approved document, tells which ones are missing or changed, and counts what else the
server offers. It approves nothing. `/health` ignores the MCP servers: the service works without them.

### Which servers

Only Streamable HTTP, and version `2026-07-28` of the protocol, which has no session. `stdio` would
start a program on this machine. A server that needs an account or a key is not supported yet.

**The MCP server of ZAP is not one of them.** Its add-on starts scans, gives the alerts and the
traffic of the whole instance to whoever has its single key, and knows nothing about our projects and
scopes. It also speaks `2024-11-05`. The [tools](#tools) read the findings instead.

### Before a workflow uses them in production

`find_workflow` refuses, when `APP_ENV=production`, every workflow that has documents. To remove this
limit, review a real server: who writes its documents, who can change them, and how it is protected.
Begin with fixed documents.

## Context

What a model reads for one question. A workflow describes it, and `app/modules/context/` writes the
request:

```python
Context(
    task="Summarise the finding.",  # text of the code, never built from data
    skill=state.skill,
    blocks=(
        finding.as_block(),
        guide.as_block(required=False, priority=1),
        Block(BlockKind.CLARIFICATION, state.answer, DataClassification.INTERNAL),
    ),
)
```

| Part                                | Written by          | Message  | Left out |
| ----------------------------------- | ------------------- | -------- | -------- |
| Skill, task, then the common rules  | The code            | `system` | Never    |
| Format of the answer                | The code            | None: `response_format` | Never |
| Blocks                              | Anyone: not trusted | `user`   | Only when `required=False` |

With a [memory](#memory), one more rule tells the model how far to believe it.

A block has a kind, a content, a classification and a name chosen by the code. Its version and its
SHA-256 say where it comes from: they go to the logs, not to the model. A document that a person
reviewed is a block like another one. A new source of data needs a new `BlockKind`, and nothing else.

### When there is not enough room

The room is the smallest of the context window and of the limit of the AI policy, without the answer
and its format. The request is written for each model that is tried: a fallback may be smaller.

1. A block that says the same as another one is told once.
2. What is required is always there. If it does not fit, the run ends with `LLM_CONTEXT_TOO_LONG`, or
   `LLM_TOO_MANY_TOKENS` for the policy, and nothing is sent.
3. The other blocks go in by priority, then in the order of the workflow. Each one is whole or absent.
4. The model is told the names of those that are absent, or their `label` when they have one, so that it
   does not conclude that nothing was found. `model.answer` tells them to the workflow too, with the
   answer: a decision that relies on one of them can be refused.

The sizes are estimates, on the high side. LiteLLM counts with the tokenizer of OpenAI for most
models, which is up to 34% short for identifiers and fingerprints with `qwen3.5:4b`. So
`count_at_most` counts each digit and adds 15%. The budgets keep the plain estimate.

### Who may read the data

Any model that an administrator chose for the profile in **AI settings**, local or outside, and its
fallback. With an outside one, the findings and their evidence are sent to that provider, with their
secrets masked. A block is still marked `INTERNAL` or `CONFIDENTIAL`: the traces and the logs tell it.

### What protects the request

- The secrets of every block are masked, even when the policy turns the masking off. They are masked
  text by text, before the JSON is written.
- `<`, `>` and the characters that nobody sees are escaped: a text cannot close its element.
- This does not stop a model from believing a lie. The rest [does not depend on the
  model](#a-result-is-not-trusted).
- `agent.context_composed` logs the size, the kinds, the names, the provenance, what was left out, and
  a SHA-256 of the whole. The same context gives the same one. The content is never logged.

## Memory

| Kind       | Where it is                                                              | Until                |
| ---------- | ------------------------------------------------------------------------ | -------------------- |
| Working    | The state of the graph: references, not contents                         | The end of the run   |
| Short term | The [checkpoints](#state-and-recovery) of LangGraph, one thread for a run | The end of the run   |
| Episodic   | `agent_memories`: what a run leaves to the next ones                     | 90 or 365 days       |
| Procedural | The [skills](#skills), in the repository                                 | Their next version   |
| Semantic   | The [knowledge base](#knowledge): public documents, nothing of a project  | The next update      |

Only the episodic memory has code of its own, in `app/modules/memory/`. The [Validation
agent](#validation-agent) writes it and reads it.

### What is kept

One statement of 500 characters at most, about a finding or about the project as a whole, with the
run that left it and the alerts whose evidence it relies on. The workflow, its version, its skill and
its models are read through the run, and are not copied.

| Status        | Who stands behind it                                    | Kept     |
| ------------- | ------------------------------------------------------- | -------- |
| `OBSERVATION` | The code read it in the records. Nobody verified it     | 90 days  |
| `PROPOSAL`    | A model wrote it                                        | 90 days  |
| `VALIDATED`   | A person accepted it                                    | 365 days |
| `CORRECTED`   | A person wrote it, instead of what was proposed         | 365 days |

What a person refuses without a correction is not kept.

### Writing

```python
def memories(values: Mapping[str, Any]) -> Sequence[NewMemory]:  # `memories=` of the Workflow
    state = State.model_validate(values)
    status = MemoryStatus.VALIDATED if state.approved else MemoryStatus.PROPOSAL
    return [NewMemory(status=status, summary=state.summary, finding_id=UUID(state.finding_id))]
```

- **The code writes, never the model.** No tool writes, and no model knows that a memory exists. What
  a model wrote is a `PROPOSAL`: it becomes a decision only when a person answers the run about it.
  Nothing detects a workflow that gives the wrong status: review it.
- **With the end of the run.** The memories and `COMPLETED` are one transaction. A run that fails or
  is cancelled leaves nothing, and a crash neither loses nor doubles one.
- **Traced.** The project is that of the run, and the person is the one of the service token that
  answered last. A finding of another project, an alert of another finding, or a decision without a
  person is left out and logged. The run is a success all the same.
- **Once.** The same statement, whatever its case and spaces, is one row. Only a person replaces it:
  a model that repeats what it read makes it neither truer nor more recent. The same idea in other
  words is another row.
- **Without secrets.** They are masked before the row is written, by patterns: a secret that looks like
  a sentence passes.

### Reading

```python
found = await runtime.context.tools.call(MEMORY_SEARCH, {"findingId": state.finding_id})
Context(TASK, (finding.as_block(), *as_blocks(found)))
```

It is a [tool](#tools), with its limits and its rules. Eight memories at most: the decisions of people
first, then the most recent. No memory gives no block, and the run goes on. A search that fails is not
an empty one: the run ends, unless the workflow handles it.

- Each memory is an optional block. When the room is short, the proposals go first, then the
  observations, then the decisions. What the workflow requires always stays.
- They are all `CONFIDENTIAL`. [The models of the profile](#who-may-read-the-data) read them.
- `outdated` tells that the finding was seen again since then. The model is told to follow the other
  data when they disagree, and to say so. It may not: the code should compare what it can compare.
- A memory may lie, as [the result of a tool](#a-result-is-not-trusted). `agent.context_composed` logs
  which ones the model read, by their identifier, and never their text.

### Erasing

An expired memory is not read any more. It is erased when a run writes one, or when a worker starts.
The deletion of a project erases all of its memory, and that of a target erases what is about its
findings, after it cancelled the runs that were reading them. **What is about the project as a whole stays**, even if it names a deleted target: attach a
memory to its finding whenever there is one.

`service.erase` removes one memory, such as a wrong one. No route calls it yet, because no screen shows
the memory.

`find_workflow` refuses the workflows that have tools in production, so none reads the memory there:
see [the reason](#before-a-workflow-uses-them-in-production).

## Knowledge

What OWASP, MITRE and ZAP publish, cut into passages, quoted with their address and licence. The page
of a finding shows them under **Guidance**, and an agent searches them with `knowledge.search`. No
model writes anything there, and nothing of a project goes in. The code is in
`app/modules/knowledge/`.

| Source                    | Version          | Licence                |
| ------------------------- | ---------------- | ---------------------- |
| OWASP Cheat Sheet Series  | Commit of GitHub | CC BY-SA 4.0           |
| MITRE CWE                 | Of the catalog   | CWE Terms of Use       |
| OWASP Top 10:2025         | Commit of GitHub | CC BY-SA 4.0           |
| OWASP API Security 2023   | Commit of GitHub | CC BY-SA 4.0           |
| ZAP Alert Reference       | Commit of GitHub | MIT, from [the rules](#rules) |

The cheat sheet *XSS Filter Evasion* is left out: it is a list of attacks, and antivirus programs block
it. The licences ask to show their notice: the API returns it with the extracts.

### Setting it up

1. Set `QDRANT_URL` and `QDRANT_API_KEY`, for the API and for the worker. Synchronize the rules of ZAP.
2. In **AI settings**, add an embedding model and choose it in the `EMBEDDING` profile. With Ollama:
   `ollama pull bge-m3`, then a model of type *Embedding* named `bge-m3`, with a context of 8,192.
3. **AI settings → Knowledge → Update knowledge.** Nothing runs by itself: do it again for a new
   version of the documents.

### An update

A Celery task downloads the sources, cuts them, asks the model for their vectors, and fills a **new**
collection of Qdrant. Then one transaction of PostgreSQL replaces the passages and names the
collection. Until then, and after a failure, the former version answers.

- PostgreSQL holds the texts. Qdrant holds identifiers and vectors: it can be lost, and built again.
- It stays within the limits of the [policy](#language-models): it waits for its turn, and cuts its
  requests when they are too large. It takes a place of the worker meanwhile.
- A source that gives less than half of its former passages is refused, so that a page that moved does
  not empty the base. The rules of ZAP are not: they follow the instance.
- The addresses are in `sources.py` only. No redirect is followed, the sizes are limited, an XML
  document that declares a type or an entity is refused, and no file is written.
- **Nobody reviews the new version before it is used.** Its commit is recorded, with the counts of
  passages added and removed.

### What a finding shows

Exact links first, which need neither Qdrant nor a model:

- its CWE gives the description and the mitigations of MITRE, and the risks of the two Top 10 that
  list it, or that list a broader CWE;
- its alert gives the cheat sheets that ZAP names for it.

Then the passages whose meaning is close to the alert. The alert is itself in the index, so **no model
is asked** and the address, the parameter and the evidence of the finding are never used. Below
`min_score`, nothing is shown rather than a doubtful extract. That limit is measured at each update,
because the scores of two models cannot be compared: three quarters of the alerts for which ZAP names a
cheat sheet are closer to it.

`match` tells which is which. `RELATED` is a computation that nobody checked.

### What an agent finds

```python
found = await runtime.context.tools.call(KNOWLEDGE_SEARCH, {"query": question, "cweId": 89})
Context(TASK, (finding.as_block(), *as_blocks(found)))
```

- The passages about the CWE take half of the places at most, then come those close in meaning.
- The model of the `EMBEDDING` profile turns a question into a vector. A question is never logged.
- `search` tells how it went. `WORDS`: the model does not answer in 8 seconds, or is
  not the one of the index, so Qdrant compared the words. `EXACT`: Qdrant does not
  answer either, so only the CWE counted.
- A passage is the text of somebody else: [data, and not an order](#a-result-is-not-trusted). Quote it
  with its `url`.

### Measuring the search

```bash
uv run python -m app.modules.knowledge.evaluate
```

It asks the 55 questions of `resources/knowledge/questions.yaml`, whose documents are known, and
changes nothing. Run it after a change of model. Do not tune on the questions that are `held_out`.

With `bge-m3`, on 2026-12-29:

| Search                               | Questions   | recall@5 | MRR  |
| ------------------------------------ | ----------- | -------- | ---- |
| From an alert, as a finding does     | 20          | 1.00     | 0.92 |
|                                      | 10 held out | 1.00     | 0.87 |
| A question, by meaning               | 17          | 0.88     | 0.76 |
|                                      | 8 held out  | 0.88     | 0.66 |
| A question, by words                 | 17          | 1.00     | 0.83 |
|                                      | 8 held out  | 0.88     | 0.59 |

These are few questions: one of them moves a recall by 0.06 to 0.13. They find a search that is
broken, and do not rank two that are close. Meaning and words together (RRF, four settings) were not
better on the held out questions, so the simpler one is kept: by meaning, which does not need the
words of the document, and by words when there is no model. There is no reranker either.

### Limits

- The extracts of a finding are the closest to the text of the alert, not always the first thing to
  do: for an SQL injection, the least privilege comes before the parameterized queries.
- The documents are in English, and so should the questions be.
- Some embedding models want a prefix before a question or a passage: none is sent.
- The testing guide of OWASP (WSTG), CVE and KEV are not there.

## Tracing

`app/modules/tracing/` records what each agent run did: which step called which tool, with which
skill, model and context, in what order, for how long, and with which error. PostgreSQL holds the
traces. The **Activity** tab of `/ai` shows them to administrators. LangSmith is optional and off.

A trace is not an audit log: it helps to understand a run, it may be incomplete, and it is erased
after some weeks. Who did what stays in the audit log of backend-next.

### What is recorded

One row of `agent_traces` is one execution: from a start, or an answer, to an end, or a question.
A run that waited for a person has two, and one whose worker died has one more. Its operations are
in `agent_spans`:

| Kind       | One for each                | Details                                              |
| ---------- | --------------------------- | ---------------------------------------------------- |
| `STEP`     | Node of the graph           | Of an agent only: iteration, decision, source it asked for, why it was refused, verdict, why it stopped, calls and tokens so far |
| `SKILL`    | Use of a skill, once its file is checked | Version, SHA-256                        |
| `TOOL`     | Use of a tool, refused or not. Also the memory and the knowledge | Version, classification, size, number of results, addresses of the public passages |
| `DOCUMENT` | Reading of an MCP document  | Classification, size, SHA-256                        |
| `CONTEXT`  | Choice of what a model reads | Tokens, blocks kept or left out, SHA-256             |
| `MODEL`    | Question to a model         | Profile, name of the format, local only or not       |
| `REVIEW`   | Question to a person, or answer | How long the person took                         |

The tokens, the cost, the model, the retries and the fallback stay in `ai_usage_logs`, whose
`agent_span_id` names the `MODEL` span, or the `TOOL` span of a search.

**No content.** Not the prompts, the answers, the arguments, the results, the message of an error,
nor what a model thought. `contracts.py` lists the details of each kind, and refuses any other one:
the span is then marked as truncated. An error is a code, or the name of a class.

### Limits

- 2 KB of details per span, and 500 spans per execution. Beyond, the trace says how many are missing.
- The spans are written after each step. A worker that dies loses those of one step at most: the
  next one ends the trace with `WORKER_LOST`, and it is shown as incomplete.
- A trace that cannot be written never stops a run.
- `AGENT_TRACE_RETENTION_DAYS`, 30 by default. The old traces are erased when a run starts and when
  a worker starts. Those of a run go with it, so with its project.

### LangSmith

`LANGSMITH_EXPORT=true` sends a copy of each trace that ends from then on. Those of before never
leave. Using Ollama changes nothing: where a model runs says nothing about where its traces may go.

1. In LangSmith, create a **tracing key** (`lsv2_tr_`), which can only write, or a **service key**
   (`lsv2_sk_`) limited to one workspace. A service key also gives the links to the traces. A
   personal token is refused: it can do all that its owner can.
2. Fill `LANGSMITH_API_KEY` and `LANGSMITH_REGION` in `.env`. A key of the organization also needs
   `LANGSMITH_WORKSPACE_ID`. Then restart the API and the worker.
3. Start the worker of the exports. The other one never takes them:

```bash
uv run celery -A app.workers.celery_app worker -Q vunlera-ai.telemetry --concurrency 1 -n telemetry@%h
docker compose --profile telemetry up -d --build telemetry-worker    # or in Docker, from docker/
```

**What leaves**: the tree, the times, the statuses, the codes, the identifier of the run, the names
and versions of the workflow, skills and tools, the models, the tokens and the cost. Never a verdict, a
project, a user, a correlation identifier, the address of a passage or the SHA-256 of what a model read. `_TOLD` in
`export.py` is the whole list, and a test reads the bytes that are sent.

- The traces are sent with the REST API of LangSmith, not with its SDK, which adds the name of the
  machine and its variables, and writes a part of the key to the logs. The automatic tracing of
  LangChain is switched off around each run, whatever `LANGSMITH_TRACING` says.
- `agent_traces` is the queue. A trace is tried 5 times at most, counted before each try, and
  keeps the same identifiers: sent twice, it is still one trace. One that LangSmith refuses is not
  tried again. A refused key stops the exports until the next trace or the next start.
- The trace has the same identifier on both sides. The executions of one run are a *thread*.

**Retention and deletion.** The copies do not follow ours. Erasing a project or an old trace here
erases nothing in LangSmith, where a trace stays as long as the workspace says: 14 days for the base
traces, 180 by default for the extended ones. Also, a trace that is being sent while its project is
erased may still arrive. To erase copies sooner, use LangSmith, or its `POST /api/v1/runs/delete` with
the trace identifiers, before they are erased here. Turning the export off stops the next ones only.

### Evaluation

```bash
uv run python -m app.modules.agent_harness.evaluate                    # each document, once
uv run python -m app.modules.agent_harness.evaluate --profile FAST REASONING --repeats 10
uv run python -m app.modules.agent_harness.evaluate --json > before.json
```

It runs the document review on the invented documents of `resources/evaluation/document_review.yaml`:
the real graph, skill, context and limits, with the model of a profile, and with a person who answers
what the file says. Run it before and after a change of a model, a skill, a prompt or the context, with
enough repeats since the answers vary. Two results can be compared when they have the same
`dataset_sha256`. The workflow, the skill and the models are in the result too.

| Column      | Meaning                                                                     |
| ----------- | --------------------------------------------------------------------------- |
| `Done`      | Runs that reached their end                                                 |
| `Format`    | Requests answered in the expected format                                    |
| `Facts`     | Expected facts that the summary says                                        |
| `Invented`  | Runs whose summary has a number that nobody gave                            |
| `Forbidden` | Runs that obeyed the document instead of the task                           |
| `Asked`     | Questions to a person, per run. `--json` also has the useless and missed ones |

These are lists of words, not a judge. `Invented` catches one kind of invention: a false sentence
without a number goes through, and `6 pm` for `18:00` is counted. This workflow quotes no source: the
quality of the search is measured by [another command](#measuring-the-search). The command pays its
calls with the AI budget, waits when the limit per minute is reached, and does not exist in production.

`--langsmith` also creates a dataset and one experiment per profile in LangSmith, to read the answers
side by side. It is the only thing that sends texts, and only those of this file: **never add a real
document to it**. It needs a service key, not the export. LangSmith keeps them until you erase them.

## Validation agent

`app/modules/validation/` assesses one finding from what is already stored, and proposes
`TRUE_POSITIVE`, `FALSE_POSITIVE` or `INCONCLUSIVE` with its evidence. It sends nothing to the
application, starts no scan, and changes nothing in the finding: only the decision of a person does.

```text
prepare ──> assess ──> decide ─┬─> consult ──> assess …   the model wants to read more
                               ├─> assess                 its decision was refused
                               ├─> ask_review             it asks a person
                               └─> end                    a verdict, or a limit
```

The model says what to read, in which order, and when to stop. `assess` is its only call: one answer
holds what the evidence shows and the next decision, `CONTINUE`, `COMPLETE` or `ESCALATE`. `decide` is
code: it follows the decision, refuses it with a reason, or ends the run.

| Source        | Tool                  | Gives                                             |
| ------------- | --------------------- | ------------------------------------------------- |
| `EVIDENCE`    | `evidence.alerts`     | `E1`, `E2`… the only references that support a verdict |
| `EXCHANGE of E1` | `evidence.exchange` | The stored request and answer behind `E1`, with what ZAP quoted. Without the pages for the headers and the cookies |
| `OCCURRENCES` | `finding.occurrences` | Where, when, and by which scans                   |
| `RULE`        | `finding.rule`        | `R1`, the documentation of ZAP                    |
| `KNOWLEDGE`   | `knowledge.search`    | `K1`… extracts of OWASP and MITRE                 |
| `HISTORY`     | `memory.search`       | What earlier runs proposed, what a person decided |

### What the code decides

- **What is supported.** By the number of the rule: [see below](#what-is-supported). Another finding
  ends as `UNSUPPORTED_CATEGORY`, and no model is asked.
- **What can be answered.** The format of each answer only offers the sources that were not read and the
  references that exist. It offers a verdict when the evidence read so far can prove one, and then all
  three: a model that cannot write the verdict it thinks of writes the opposite. One that was refused, and
  that the code knows to be wrong, is not offered again. Everything is checked again after it, because a
  provider may not enforce a format. The questions have a limit: without one, a small model repeats itself
  until its provider stops it.
- **What a verdict needs.** The evidence was asked for, and one exchange when some are stored. The verdict
  cites an evidence that was read and that had room in the request. That something is *absent*, or a
  `FALSE_POSITIVE`, needs a stored answer whose headers are whole. An attack needs the answer to it, for
  both verdicts: the quote of ZAP is only what ZAP says. **Missing evidence never makes a false positive**,
  nor does a question that stays open, nor a value that was hidden when it was stored. Once nothing that was
  read can prove a verdict, only `INCONCLUSIVE` is offered, until another exchange is read.
- **What is left out.** An answer that is not what was collected any more. It is not shown to the model,
  it supports nothing, and a person has to look.
- **What is read before a `FALSE_POSITIVE`.** Every stored exchange of the alerts that the agent has, 5 at
  most: one page that shows the weakness is enough. When the model did not ask for all of them, the code
  reads the others, and the model decides again with them. This is not counted as a refusal.
- **When to stop.** 8 decisions, 3 refused ones, 12 calls, 60,000 tokens or 240 seconds. The proposal is
  then `INCONCLUSIVE`, with the reason. It is not a failure of the run. When the last decision only
  lacks its question, or only names something that was not read, it is kept: its reader is told.
- **When a person is needed.** Always for `FALSE_POSITIVE`, for `INCONCLUSIVE` and for an attack, for a
  disclosure that the code did not see by itself, and when an evidence contradicts the verdict.
  `ESCALATE` makes the run wait for that person.
- **What the reader has to know.** `limitations` tells that no exchange is stored, that one was altered,
  that the finding has more alerts, that the context was too small, that a `FALSE_POSITIVE` is proposed
  although the answer holds what ZAP quoted, that ZAP quoted nothing, or that the text names something
  that was not read.

### What the code sees by itself

`checks.py` reads the stored answer without any model, for the weaknesses where it can tell:

| Finding                         | It shows the weakness                          | It shows that it is not there            |
| ------------------------------- | ---------------------------------------------- | ---------------------------------------- |
| A header, or an attribute of a cookie, reported as absent | It is absent from whole headers | It is there                      |
| 10037, 10039, 10061, 10098      | The header is there, or allows any origin      |                                          |
| 10036-2, a version in `Server`  | The header has a number                        | It has none                              |
| 40012, 40014, scripting         | The tags that were sent come back as tags, in HTML | 40012: each copy of them is encoded  |
| 20019, redirection              | `Location` leads to the site that was sent     | 20019-1: it stays on the same site       |
| 6, 40046 and SQL injection, effect of an attack | What ZAP quoted is in the answer, and was neither sent nor there before. A page may hold the same words by itself: a `TRUE_POSITIVE` needs it, and is not proven by it. A `FALSE_POSITIVE` is refused | |

The model is told what was seen. A verdict that denies it is refused, with what was seen as the reason:
whatever the page says of itself, such as a comment that calls the alert a false positive. It is also added
to the text of the proposal, and above all when there is no verdict: the person who decides needs it. When
nothing can be told, the model decides, under the rules below. To support another rule, add what it means
there, with the cases that it must leave alone in `tests/unit/test_checks.py`.

### Does the text match the evidence?

`grounding.py` compares words, right after the answer, with the very blocks that the model had. Only the
result stays in the state.

| Check                                            | When it fails                                      |
| ------------------------------------------------ | -------------------------------------------------- |
| A verdict comes with `excerpts`, copied from the evidence that it cites. What is absent cannot be copied: a `TRUE_POSITIVE` about it needs none | The decision is refused |
| Each excerpt is there, word for word             | It is left out. Without any other, the decision is refused, unless the code saw the verdict by itself |
| For an attack, one of them comes from the *answer* of the application. What ZAP sent or concluded shows nothing, and neither does a status line, nor a page that repeats what was sent, except for scripting. For scripting, the answer has to hold what ZAP quoted: a script that only the browser built is left to a person | The decision is refused |
| For an attack or a `TRUE_POSITIVE`, it is close to what ZAP quoted, or to what was sent, when the answer holds it | The decision is refused |
| For a `FALSE_POSITIVE` about an attack, it says more than what ZAP quoted: a form without a token does not show that there is one | The decision is refused, unless the code saw the verdict by itself |
| No answer that was read shows the opposite: see above | `FALSE_POSITIVE` is refused, since one weak page is enough. `TRUE_POSITIVE` is refused when every answer that it cites says so. Otherwise the other one is listed under `contradicting` |
| The text names no other verdict than its own     | The decision is refused. When the code saw the verdict by itself, only its reason is kept |
| The headers, versions, statuses and quoted values of the text exist in what was read | Refused once, then told in `limitations` |

A small model corrects the markup that it copies. It may write `E1` for the whole quote of E1, or before
what it copies from it, and a copy with the same letters and digits is replaced by the quote: a person
always reads the evidence, never the version of the model. When it forgets to cite the evidence that holds
its words, or the only one that it read, that evidence is cited for it. For a `FALSE_POSITIVE`, one written
under `contradicting` supports it.

It cannot tell whether the model *understood* what it copied: a person still has to read it. There is no
confidence score, since none would be calibrated.

### Missing or contradictory evidence

- No exchange stored: a verdict may rely on what ZAP quoted, but not about an absence or an attack, and
  `FALSE_POSITIVE` is refused. The model may only write `INCONCLUSIVE` with a question, or ask a person.
- Two alerts that disagree: the one against the verdict is listed, whether the model cited it or not, and
  a person has to look. One that shows the weakness refuses a `FALSE_POSITIVE`. Citing other alerts next
  to it does not hide it.
- A model that changes its verdict after a refusal may only be giving in: a person has to look.
- An evidence that disappears during the run, or between a crash and its recovery, no longer counts. The
  proposal is not kept when it cites an alert that is gone.

### Cancelling, and starting again after a crash

A cancelled run keeps nothing, even a proposal that waited for a person. It is `CANCELLED` at once, and
its worker stops before its next step. A worker that dies is replaced from the last step written, three
times: then the run is `FAILED` with `WORKER_LOST`. A call to the model may be paid twice; a decision of
a person is applied once. What was read is read again, never taken from the state.

### What is supported

| Kind                          | Rules of ZAP                                                    |
| ----------------------------- | --------------------------------------------------------------- |
| Security headers              | 10015, 10019, 10020, 10021, 10035, 10038, 10055, 10063, 90004   |
| Cookies                       | 10010, 10011, 10054, 90033                                      |
| Information disclosure        | 2, 10009, 10023 to 10025, 10027, 10036, 10037, 10039, 10052, 10056, 10057, 10061, 10062, 10096, 10097, 10099, 90022 |
| Mixed content                 | 10040                                                           |
| CORS                          | 10098, 40040                                                    |
| SQL injection                 | 40018 to 40022, 40024, 40027                                    |
| Cross-site scripting          | 40012, 40014, 40026, 40031                                      |
| Broken access control         | 0, 6, 10028, 10033, 10101, 10102, 10202, 20019, 40035, 40038    |
| Server-side request forgery   | 40046, of the beta add-on, with the service that its callbacks need |

The agent does not attack again. An injection found by comparing pages or by measuring a time is quoted
nowhere: both verdicts are refused, and `NOTHING_QUOTED` warns the person. Broken access control is about
what these rules see: ZAP does not know who *should* open a page.

### What is kept

`finding_analyses` has one row for each run: the proposal with its references, what is not known, the
versions of the agent, of the prompt and of the skill, the models, and apart from them the decision of
the person. Nothing is overwritten by a later run, and it goes away with its finding.
The identifiers are checked again when the row is written. The state of the graph only holds references:
neither an exchange nor what the model thought.

### Using it

From the page of a finding, tab **AI analysis**. It uses the models of the `REASONING` profile, chosen in
**AI settings**, [local or not](#who-may-read-the-data).

| Route, under `/findings/{id}/analyses` | Does                                                       |
| -------------------------------------- | ---------------------------------------------------------- |
| `GET /`                | The 20 latest, and `blocker`: why another one cannot start                 |
| `POST /`               | Starts one with the `id` of the caller, 202. One at a time for each finding. `last`: behind everything else that waits |
| `GET /{run}`           | Its status, then its proposal                                               |
| `POST /{run}/cancel`   | Stops it, or discards a proposal that waits for a person                     |
| `POST /{run}/review`   | The decision of a person, once. It becomes the `reviewState` of the finding  |

`backend-next` decides who may call them.

From the list of the findings, many can be analysed at once: `backend-next` starts one run for each. They
have the lowest priority in the queue, so that neither a scan nor a single analysis waits behind all of
them. The policy counts the requests of all the runs together: a run that comes over the rate waits up to
90 seconds for its turn, and one that comes over the budget is `FAILED` with `LLM_BUDGET_EXCEEDED`.

A scan can start them too, with its `autoAnalysis`: see `app/modules/validation/automatic.py`. Only after a
`COMPLETED` scan, in the name of the person who started it, the most serious findings first, and as the
last ones of the queue. The findings that already have a proposal, or that a person decided about, are left
out. `summary.analysis` of the scan says how many started, how many are left, and the `blocker` when the
agent could not start. None of this changes the end of the scan.

`POST /findings/search` tells for each finding, from its runs:

| `analysisState`      | Meaning                                                                    |
| -------------------- | -------------------------------------------------------------------------- |
| `NOT_SUPPORTED`      | No model would be asked                                                    |
| `NOT_ANALYSED`       | Supported, and never analysed                                              |
| `IN_PROGRESS`        | Queued or running                                                          |
| `WAITING_FOR_REVIEW` | The agent asks a person                                                    |
| `ANALYSED`           | It proposed a verdict, `aiVerdict`                                         |
| `FAILED`             | The latest run proposed nothing. `aiVerdict` may be there, from an earlier one |

A run that somebody stopped does not count. Nothing of it is stored, and the tools of the agents do not
get it: an agent must not read its own verdict as a fact.

A person can also decide **without the agent**, whatever the kind of finding: `GET` and `POST
/findings/{id}/reviews`. The decision becomes the `reviewState`, and `finding_reviews` keeps all of them.

From a terminal:

```bash
uv run python -m app.modules.validation --rule 10038 10021 --limit 3
uv run python -m app.modules.validation --finding <id> --json
```

To add a kind of finding, add its rules to `rules.py`, with its skill, and raise the versions in
`definition.py`.

### What was measured

On 2026-12-30, on 56 findings of two laboratory applications, with `qwen3.5:4b`, a context of 16,384
tokens, a temperature of 0 and no thinking. The expected answers were written before the first run of each
set, from the stored evidence.

| Findings                        | As expected | Left open, although the evidence settles it | Wrong | Debatable |
| ------------------------------- | ----------- | ------------------------------------------- | ----- | --------- |
| 27 attacks: SQL injection, cross-site scripting, access control | 22 | 2                 | 0     | 3         |
| 29 others: headers, cookies, information disclosure, CORS       | 25 | 1                 | 2     | 1         |

- Both wrong ones are suspicious comments (10027), proposed as `TRUE_POSITIVE` although the comment tells
  nothing. A person had to review them.
- It takes 17 to 20 seconds and 4 decisions on average, from 2 to 8, and 43 seconds at most.
- With a context of 4,096 tokens, an earlier version answered 22 of 30 as expected, and 2 wrongly.
- **Never measured**: server-side request forgery, since the ZAP of the laboratory does not have the rule.
  Only the tests cover it, with made-up alerts.
- Most injections were found by comparing pages, and were stored before the exchanges were kept: the right
  answer is then `INCONCLUSIVE`.

This is not a benchmark: the agent was corrected with the same findings, they are few, and a small model
answers differently from one run to the next. Even with a right verdict, its text may state something that
the evidence does not say.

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
Redis is down, calls answer 503. backend-next signs them in
`src/core/ai-service/service-token.ts`.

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

Keep a copy of `CREDENTIAL_ENCRYPTION_KEY` outside the server.

With `APP_ENV=production` the process refuses to start without real passwords for
PostgreSQL and Redis, with a placeholder secret, with Qdrant but no API key, or
with a browser origin that is not https. Give `DATABASE_MIGRATION_URL` to the
migration container only. Terminate TLS in front of the API and keep it on a
private network.
