# Frontend integration

How a browser application signs users in and calls this API. Every route, with
its parameters, is in Swagger at `/api/docs`.

## Calling the API

- Send cookies: `credentials: 'include'`. The session is an `HttpOnly` cookie,
  so there is no token to store or to read.
- The origin of the page must be in `TRUSTED_ORIGINS`. Browsers send `Origin`
  themselves; writes from any other origin get `403`.
- The frontend and the API must share a site, such as `app.example.com` and
  `api.example.com`: the cookies are `SameSite=Lax`.

There are two response formats:

|                   | Vunlera routes                                            | Better Auth, `/api/v1/auth/*` |
| ----------------- | --------------------------------------------------------- | ----------------------------- |
| Success           | `{ data, meta, error: null }`                             | The result itself             |
| Failure           | `{ data: null, meta, error: { code, message, details } }` | `{ code, message }`           |
| Too many requests | `429`, `Retry-After`                                      | `429`, `X-Retry-After`        |

Branch on `code`, never on `message`. On validation errors `details` lists
`{ field, messages }`. Show `meta.requestId` with unexpected errors: it finds the
request in the logs and in the audit trail.

Lists take `page` and `limit` (100 at most) and return `meta.pagination` with
`page`, `limit`, `total` and `totalPages`.

The official client works too: `createAuthClient` from `better-auth/client` with
`baseURL: '<API>/api/v1/auth'`, `twoFactorClient()` and `passkeyClient()`. Only
the routes shown in Swagger answer; the others give `404`.

## After each page load

`GET /users/me` gives the user, the role and `mfaStatus`. It answers `401` without
a session.

| `mfaStatus`           | Meaning                                  | Show                      |
| --------------------- | ---------------------------------------- | ------------------------- |
| `satisfied`           | Nothing missing                          | The application           |
| `enrollment_required` | The role needs a second factor, none yet | Set-up of a second factor |
| `step_up_required`    | Password only, but a factor exists       | Sign-in with that factor  |

Until it is `satisfied`, other routes answer `403` with
`MFA_ENROLLMENT_REQUIRED` or `MFA_STEP_UP_REQUIRED`. A policy can change while a
session is open, so handle both codes everywhere, and `401` as well.

## Sign-in

1. `POST /auth/sign-in/email` with `email` and `password`, and the CAPTCHA token.
2. `{ "twoFactorRedirect": true }` means there is no session yet. Ask for the code:
   - `POST /auth/two-factor/verify-totp` with `code`, and `trustDevice: true` to
     skip this step for 7 days on this browser;
   - or `POST /auth/two-factor/verify-backup-code` with a recovery code.
3. Read `GET /users/me`.

| Code                                 | Status | What to do                                            |
| ------------------------------------ | ------ | ----------------------------------------------------- |
| `INVALID_EMAIL_OR_PASSWORD`          | 401    | Same message whether or not the account exists        |
| `EMAIL_NOT_VERIFIED`                 | 403    | A new link has been sent                              |
| `BANNED_USER`                        | 403    | Suspended: contact an administrator                   |
| `ACCOUNT_TEMPORARILY_LOCKED`         | 429    | Wait 15 minutes, or reset the password                |
| `INVALID_CODE`                       | 401    | Ask for the code again                                |
| `TOTP_CODE_ALREADY_USED`             | 401    | **Back to the password**, then wait for the next code |
| `INVALID_TWO_FACTOR_COOKIE`          | 401    | Back to the password: this step expired               |
| `TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE` | 400    | Back to the password                                  |

An authenticator code works once. The code that finished the set-up cannot be
used again to sign in within the same 30 seconds.

`POST /auth/sign-out` ends the session.

## CAPTCHA

When `TURNSTILE_SECRET_KEY` is set, `/auth/sign-in/email` and
`/auth/request-password-reset` need the token of the Cloudflare Turnstile widget
in the `x-captcha-response` header.

A token is valid for 5 minutes and for one request: reset the widget after every
attempt, failed ones included.

| Code                  | Status | Meaning                                            |
| --------------------- | ------ | -------------------------------------------------- |
| `MISSING_RESPONSE`    | 400    | No token                                           |
| `VERIFICATION_FAILED` | 403    | Invalid, expired or already used: reset the widget |
| `UNKNOWN_ERROR`       | 500    | Cloudflare did not answer: try again later         |

## Second factors

`GET /users/me/security` gives what is set up, the recovery codes left and
`freshUntil`.

**Authenticator app**

1. `POST /auth/two-factor/enable` with `password` returns `totpURI`, to show as a
   QR code, and `backupCodes`, shown this once.
2. `POST /auth/two-factor/verify-totp` with the first `code` turns it on.

**Passkey**, which counts as two factors:

```js
const options = await get('/auth/passkey/generate-register-options');
const credential = await navigator.credentials.create({
  publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(options),
});
await post('/auth/passkey/verify-registration', {
  response: credential.toJSON(),
  name: 'Work laptop',
});
```

To sign in, without a password:

```js
const options = await get('/auth/passkey/generate-authenticate-options');
const credential = await navigator.credentials.get({
  publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(options),
});
await post('/auth/passkey/verify-authentication', {
  response: credential.toJSON(),
});
```

Get new options for every attempt. The browser throws `NotAllowedError` when the
user cancels or the PIN or biometrics fail. The page must be on `PASSKEY_RP_ID` or
one of its subdomains.

**Removing one**: `POST /auth/two-factor/disable` with `password`, or
`POST /auth/passkey/delete-passkey` with `id`. `409 MFA_REQUIRED_BY_POLICY` means it
is the last factor of a role that needs one: offer to add another first.

## Critical actions

Changing factors, the e-mail address, a role, a security policy, an AI provider or
the AI policy, resetting someone's MFA and permanent deletions need an identity proven less than 15 minutes
ago. Otherwise they answer `403 SESSION_NOT_FRESH`:

1. Ask for the password or, when the account has an authenticator app, for a new
   code of that app.
2. `POST /sessions/current/reauthenticate` with `password` or `code`.
3. Repeat the request.

| Code                         | Status | What to do                                   |
| ---------------------------- | ------ | -------------------------------------------- |
| `REAUTHENTICATION_FAILED`    | 403    | Wrong password or code, or code already used |
| `PASSKEY_REQUIRED`           | 409    | Only passkeys: sign in again with one        |
| `ACCOUNT_TEMPORARILY_LOCKED` | 429    | Failures count towards the sign-in lockout   |

## Pages that e-mails open

| Page                         | What it does                                                      |
| ---------------------------- | ----------------------------------------------------------------- |
| `/accept-invitation#token=…` | Activates an invited account                                      |
| `/forgot-password`           | `POST /auth/request-password-reset` with `email` and `redirectTo` |
| `/reset-password?token=…`    | `POST /auth/reset-password` with `token` and `newPassword`        |

- **Invitation**: read the token after the `#`, then remove it from the address
  bar. `POST /invitations/preview` with `token` gives the address, role and project;
  `POST /invitations/accept` with `token`, the name and the `password` creates the
  account. No session is opened: continue with the sign-in.
- **Reset**: `redirectTo` is the address of the `/reset-password` page. The answer
  is the same whether or not the account exists. With an expired link the page
  receives `?error=INVALID_TOKEN` instead of the token. Every session is closed.
- **New address**: `POST /auth/change-email` with `newEmail` and `callbackURL`. The
  current address approves, then the new one confirms. Both links go through the
  API, which redirects to `callbackURL`, with `?error=…` when a link is not valid.
  The change closes every session.

Passwords have 12 to 128 characters. `PASSWORD_COMPROMISED` means that the password
is known from a data breach: ask for another one.

## Notifications

`GET /notifications/unread-count` for the badge, `GET /notifications` for the list
(filters `unread`, `type`, `severity`), `POST /notifications/:id/read` and
`POST /notifications/read-all`. There is no push: poll the count, for example every
minute. Polling counts as activity and postpones the idle timeout, so stop it when
the page is hidden.

## AI settings

Under `/api/v1/ai`, used by the `/ai` page. Every role may read `GET /summary`: whether
AI is enabled and, per task, its availability, model name and provider type. Every
other route is for ADMIN. Every body and answer is
typed in Swagger. The Python service validates them, so a `VALIDATION_ERROR` uses its
wording.

| Route                      | Purpose                                              |
| -------------------------- | ---------------------------------------------------- |
| `GET /status`              | The AI service answers and accepts our credentials   |
| `GET`, `POST /providers`   | List, register                                       |
| `PATCH /providers/:id`     | Rename, enable, disable, replace the API key         |
| `POST /providers/:id/test` | `{ modelId }`: a tiny real request, up to 15 seconds |
| `GET`, `POST /models`      | List, register                                       |
| `PATCH /models/:id`        | Specifications, enable, disable                      |
| `GET /profiles`            | Only the profiles configured so far                  |
| `PUT /profiles/:name`      | `FAST`, `REASONING`, `REPORTING` or `EMBEDDING`      |
| `GET`, `PATCH /policy`     | Budgets and limits                                   |
| `GET /usage?days=30`       | 1 to 365 days, in UTC                                |

- **Provider**: `name`, `providerType` (`OPENAI`, `ANTHROPIC`, `GEMINI`, `XAI`; final),
  `baseUrl` (https, http to localhost outside production, or null for the provider's
  own), `enabled`. `apiKey` is only ever sent, never returned. A new `baseUrl` needs the
  `apiKey` again. `status` is `UNTESTED`, `CONNECTED` or `FAILED`, with `lastError` and
  `lastTestedAt`.
- **Model**: `providerId`, `modelIdentifier` and `modelType` (`CHAT`, `EMBEDDING`) are
  final. `displayName`, `description`, `enabled`. For a well-known model the rest can
  be left out: `contextWindow`, `maxOutputTokens`, `inputCostPerMillion`,
  `outputCostPerMillion` and `capabilities` (`structuredOutputs`, `toolCalling`,
  `vision`, `reasoning`). Otherwise a `VALIDATION_ERROR` names the first missing one.
- **Profile**: `primaryModelId`, `fallbackModelId`, `temperature`, `maxOutputTokens`,
  `timeoutSeconds` (1 to 300), `maxRetries` (0 to 5), `description`, `enabled`. `PUT`
  replaces them all and takes the `version` that was read, or 0 for a new profile.
  `CONFLICT` means that someone changed it: reload. `EMBEDDING` has no fallback,
  temperature or output limit.
- **Policy**: `dailyBudgetUsd`, `monthlyBudgetUsd`, `maxTokensPerRequest`,
  `maxRequestsPerMinute`, `maxConcurrentRequests`, `fallbackEnabled`,
  `sensitiveDataRedaction`. `enabled: false` stops every call.
- A test answers 200 with `connected: false`, `errorCode` and `message` when the
  provider fails, and `CONFLICT` when the policy refuses the request.

`POST /providers`, `PATCH /providers/:id` and `PATCH /policy` are
[critical actions](#critical-actions). Every route can answer 503
`AI_SERVICE_UNAVAILABLE`; after one, reload before trying a change again.

## Targets

Under `/api/v1/projects/:projectId/targets`. The screens are `/targets`, the Targets
tab of a project and `/projects/:projectId/targets/:id`. Every body and answer is
typed in Swagger.

| Route                                                       | Who                                 |
| ----------------------------------------------------------- | ----------------------------------- |
| `GET /`, `GET /:id`                                         | ADMIN, the owner, every member      |
| `POST /`, `PATCH /:id`                                      | ADMIN, the owner, PENTESTER members |
| `POST /:id/archive`, `/unarchive`                           | ADMIN, the owner, PENTESTER members |
| `POST /:id/scope/approve`                                   | ADMIN, the owner                    |
| `DELETE /:id`, `POST /:id/restore`, `DELETE /:id/permanent` | ADMIN                               |

- The list has `search`, `environment`, `status` (`ACTIVE`, `ARCHIVED`), `scopeStatus`
  (`PENDING_APPROVAL`, `APPROVED`), `sortBy` and `sortOrder`, and `deleted` for ADMIN. It
  leaves the scope out.
- Send `scope` whole: `allowedOrigins`, `includePaths` and `excludePaths`. Show the
  answer rather than what was typed: addresses and paths come back normalised.
- Approve with `{ scopeRevision }` of the target on screen. `TARGET_SCOPE_CHANGED`
  means that it changed: reload and review again. `TARGET_AUTHORIZATION_INCOMPLETE`
  gives `details.reasons`: `AUTHORIZATION_REFERENCE_MISSING`,
  `ENGAGEMENT_PERIOD_MISSING` or `ENGAGEMENT_PERIOD_OVER`, to correct on the project.
- `TARGET_ALREADY_EXISTS` gives `details.field`, `name` or `baseUrl`.
- `DELETE /:id/permanent` is a [critical action](#critical-actions).

## Authentication profiles

Under `/api/v1/projects/:projectId/targets/:targetId/auth-profiles`. The screen is the
Authentication tab of the target. A VIEWER has no access: hide the tab.

| Route                                                                               | Who                                 |
| ----------------------------------------------------------------------------------- | ----------------------------------- |
| `GET /`, `/capabilities`, `/:id`, `/:id/script`, `/:id/tests`, `/:id/tests/:testId` | Members, except VIEWER              |
| `POST /`, `PATCH /:id`, `PUT /:id/credentials`, `POST /:id/duplicate`               | ADMIN, the owner, PENTESTER members |
| `POST /:id/enable`, `/disable`, `/archive`, `/unarchive`                            | ADMIN, the owner, PENTESTER members |
| `POST /:id/script/approve`, `DELETE /:id/script`                                    | ADMIN, the owner, PENTESTER members |
| `POST /:id/tests`, `POST /:id/tests/:testId/cancel`                                 | ADMIN, the owner, PENTESTER members |
| `DELETE /:id`, `POST /:id/restore`                                                  | ADMIN                               |

- The list has `search`, `method`, `status` and `state` (`ACTIVE`, `ARCHIVED`, `DELETED`,
  the last for ADMIN).
- `GET /capabilities` says which methods can be tested. `blockers` at the top stop every
  test, those of a method only that one. A profile can be written in any case.
- `configuration.method` decides the other fields. `configuration` and `verification` are
  replaced whole by a `PATCH`. An address outside the scope answers `VALIDATION_ERROR`
  with its field, such as `configuration.loginUrl`.
- Credentials are write-only: show `hasCredentials` and `credentialsUpdatedAt`. `cookies`
  for `MANUAL`, `username` and `password` otherwise, and `dedicatedAccount: true` once the
  user confirmed it. `PUT /:id/credentials` is a [critical action](#critical-actions).
- `POST /:id/tests` answers 202 at once. Poll `GET /:id/tests/:testId` until `finishedAt`:
  up to four minutes. `status` is about the execution, `verdict` about the profile, and
  `reason` explains both. `TARGET_SCOPE_NOT_APPROVED` and `ENGAGEMENT_NOT_OPEN` are to
  correct on the target and on the project.
- `VERIFIED` is about the configuration: no session stays open. `STALE` needs a new test.
- `script` appears after a first `AI_ASSISTED` success. Show `GET /:id/script` as text, then
  approve with its `hash`. `CONFLICT` means that it changed.

## OWASP ZAP

Under `/api/v1/zap`. Every role may read `GET /summary`: `available`, `version` and
`capabilities`, and the [rules](#owasp-zap-rules). The rest is for ADMIN.

- `PUT /settings` takes `baseUrl`, `apiKey`, `timeoutSeconds` (1 to 10) and `enabled`.
  Leave `apiKey` out to keep the stored one; it is never returned, and a new `baseUrl`
  needs it again. `PUT /settings/api-key` replaces it. Both are
  [critical actions](#critical-actions).
- `POST /check` takes up to 20 seconds and answers 200 whatever it finds: read `status`
  and `message`. `status` is null until the first check after a change.
- `stale: true`: the last check failed, and what is shown is older. Say so.
- `GET /ai/status` has `zap: { status, lastCheckedAt }`, or null.

### OWASP ZAP rules

Under `/api/v1/zap/rules`. Every role reads them; `POST /sync` is for ADMIN.

- `GET /` is paginated, with `search`, `type` (`ACTIVE`, `PASSIVE`), `risk`, `cwe`,
  `addOn` and `available`. One entry per alert: `alertRef` (`10038-1`) is unique and
  `pluginId` (`10038`) is not. `risk`, `cweId` and `addOnId` can be null.
- `GET /:id` adds `description`, `solution`, `referenceUrls` and `tags`. They come from the
  ZAP project: show them as text, never as HTML.
- `available: false`: ZAP no longer has the rule. It stays, for older findings.
- `POST /sync` takes up to 25 seconds and answers 200 whatever happens: read `status`
  and `message`. After `FAILED` the catalog is as it was. `CONFLICT`: ZAP is disabled, its
  settings changed meanwhile, or a synchronization is already running.
- `GET /sync-status`: `status` is null until the first synchronization with the
  configured ZAP. `message` is always null except for ADMIN.

### OWASP ZAP policies

Under `/api/v1/zap/policies`. Every role reads them; `POST /sync` is for ADMIN and works
like that of the rules, which must have run first (`CONFLICT` otherwise).

- `GET /` is paginated, with `search`, `source` and `status`. `GET /stats` counts both.
- `status`: `UNAVAILABLE` (ZAP lost it), `STALE` (ZAP changed: synchronize again),
  `INCOMPATIBLE` (it enables rules that cannot run) or `AVAILABLE`.
- `GET /:id/rules` is paginated, with `search`, `enabled`, `available` and `risk`. `name`
  is null and `alerts` empty for a rule that the catalog of rules does not have.
- `attackStrength` and `alertThreshold` are often `DEFAULT`: the default of the policy,
  which ZAP does not tell. Show it as such.
- `GET /:id/compatibility` explains the status: `staleReasons`, `missingRules`,
  `unmetDependencies` and `unlistedRules`.

## Roles

Hide what a role cannot do, but do not rely on it: the API decides. `ADMIN`
administers; `PENTESTER` and `VIEWER` only see their own account and projects.
Audit trail, users, invitations and policies answer `403 FORBIDDEN` to them.
