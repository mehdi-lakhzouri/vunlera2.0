"use client";

import * as React from "react";
import { Info } from "lucide-react";

import type {
  AuthCredentialSummary,
  AuthMethod,
  AuthProfileConfigInput,
  AuthSessionManagement,
  AuthVerificationStrategy,
} from "@/lib/api/types";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

/** A field `<Label>` with an (i) icon that explains the field on hover/focus. */
export function FieldLabel({
  hint,
  htmlFor,
  children,
}: {
  hint: string;
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <Label htmlFor={htmlFor}>{children}</Label>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            className="text-muted-foreground/70 transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:outline-none"
            aria-label={`About ${typeof children === "string" ? children : "this field"}`}
          >
            <Info className="size-3.5" />
          </button>
        </TooltipTrigger>
        <TooltipContent className="max-w-64 text-xs">{hint}</TooltipContent>
      </Tooltip>
    </div>
  );
}

/**
 * Only the methods/session-management values the backend actually builds ZAP
 * config strings for (see `auth-config-validation.domain.ts` SUPPORTED_METHODS
 * and `auth-config-builder.domain.ts`). HTTP/SCRIPT auth and SCRIPT session
 * management are modelled server-side but rejected as "not supported in this
 * release" — omitted here so the form can never produce a guaranteed-to-fail config.
 */
const AUTH_METHOD_OPTIONS: { value: AuthMethod; label: string }[] = [
  { value: "FORM", label: "Form-based (POST body)" },
  { value: "JSON", label: "JSON (REST login)" },
  { value: "BROWSER", label: "Browser-based (SPA login)" },
];

const SESSION_MANAGEMENT_OPTIONS: {
  value: AuthSessionManagement;
  label: string;
}[] = [
  { value: "COOKIE", label: "Cookie-based" },
  { value: "HEADER", label: "Header-based (e.g. Bearer token)" },
  { value: "HTTP_AUTH", label: "HTTP authentication" },
  { value: "AUTODETECT", label: "Auto-detect" },
];

const VERIFICATION_STRATEGY_OPTIONS: {
  value: AuthVerificationStrategy;
  label: string;
}[] = [
  { value: "RESPONSE", label: "Check response" },
  { value: "REQUEST", label: "Check request" },
  { value: "BOTH", label: "Check request & response" },
  { value: "POLL", label: "Poll a URL" },
  { value: "AUTODETECT", label: "Auto-detect" },
];

export const DEFAULT_AUTH_PROFILE_CONFIG: AuthProfileConfigInput = {
  authMethod: "FORM",
  sessionManagement: "COOKIE",
  verificationStrategy: "RESPONSE",
  loginUrl: "",
  loginRequestData: "",
  loggedInIndicator: "",
  loggedOutIndicator: "",
  username: "",
  password: "",
};

const ENV_REF_RE = /^env:[A-Z][A-Z0-9_]{0,127}$/;
const CREDENTIAL_METHODS: AuthMethod[] = ["BROWSER", "FORM", "JSON"];

/** True when `ref` is a well-formed `env:VAR_NAME` secret reference. */
export function isValidSecretRef(ref: string): boolean {
  return ENV_REF_RE.test(ref.trim());
}

/**
 * Client-side mirror of the backend's fail-closed validation (never a
 * substitute for it — the backend re-validates on every write). Used only to
 * give instant feedback and gate the submit button; every returned string is
 * shown to the user verbatim.
 *
 * `allowEmptyCredential` mirrors the backend's draft-edit carry-forward: when
 * editing a version that already has a credential configured and the user
 * hasn't opted to replace it, submitting with no credential fields at all is
 * valid (the existing one is kept) rather than an error.
 */
export function validateAuthProfileConfigInput(
  config: AuthProfileConfigInput,
  options: { allowEmptyCredential?: boolean } = {},
): string[] {
  const errors: string[] = [];

  if (config.authMethod === "BROWSER") {
    if (!isHttpUrl(config.loginPageUrl)) {
      errors.push("Browser-based auth requires a valid http(s) login page URL.");
    }
  }
  if (config.authMethod === "FORM" || config.authMethod === "JSON") {
    if (!isHttpUrl(config.loginUrl)) {
      errors.push(`${config.authMethod} auth requires a valid http(s) login URL.`);
    }
    const body = config.loginRequestData ?? "";
    if (!body.includes("{%username%}") || !body.includes("{%password%}")) {
      errors.push(
        "Login body must include both the {%username%} and {%password%} placeholders.",
      );
    }
  }

  if (
    config.sessionManagement === "HEADER" &&
    !(config.sessionHeaders ?? "").trim()
  ) {
    errors.push("Header-based session management requires a headers template.");
  }

  if (config.verificationStrategy === "POLL") {
    if (!isHttpUrl(config.pollUrl)) {
      errors.push("Poll verification requires a valid http(s) poll URL.");
    }
  } else if (
    config.verificationStrategy === "RESPONSE" ||
    config.verificationStrategy === "REQUEST" ||
    config.verificationStrategy === "BOTH"
  ) {
    if (!(config.loggedInIndicator ?? "").trim() && !(config.loggedOutIndicator ?? "").trim()) {
      errors.push(
        "This verification strategy requires a logged-in or logged-out indicator.",
      );
    }
  }

  if (CREDENTIAL_METHODS.includes(config.authMethod)) {
    errors.push(...validateCredential(config, options));
  }

  return errors;
}

function validateCredential(
  config: AuthProfileConfigInput,
  options: { allowEmptyCredential?: boolean },
): string[] {
  const hasUsername = Boolean(config.username?.trim());
  const hasPassword = Boolean(config.password?.trim());
  const hasUsernameRef = Boolean(config.credentialUsernameRef?.trim());
  const hasSecretRef = Boolean(config.credentialSecretRef?.trim());
  const simpleAttempted = hasUsername || hasPassword;
  const advancedAttempted = hasUsernameRef || hasSecretRef;

  if (simpleAttempted && advancedAttempted) {
    return [
      "Provide either a username/password or an environment-variable reference — not both.",
    ];
  }
  if (!simpleAttempted && !advancedAttempted) {
    return options.allowEmptyCredential
      ? []
      : [
          "A credential is required for this auth method: enter a username/password, or an environment-variable reference.",
        ];
  }
  if (simpleAttempted) {
    const errors: string[] = [];
    if (!hasUsername) errors.push("Username is required.");
    if (!hasPassword) errors.push("Password is required.");
    return errors;
  }
  const errors: string[] = [];
  if (!hasUsernameRef) errors.push("Username reference is required.");
  else if (!isValidSecretRef(config.credentialUsernameRef as string)) {
    errors.push('Username reference must look like "env:VAR_NAME".');
  }
  if (!hasSecretRef) errors.push("Password reference is required.");
  else if (!isValidSecretRef(config.credentialSecretRef as string)) {
    errors.push('Password reference must look like "env:VAR_NAME".');
  }
  return errors;
}

function isHttpUrl(value: string | undefined): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function AuthProfileConfigForm({
  value,
  onChange,
  disabled,
  existingUsername = null,
  existingSecret = null,
}: {
  value: AuthProfileConfigInput;
  onChange: (value: AuthProfileConfigInput) => void;
  disabled?: boolean;
  /** Pass when editing a draft that already has a credential configured. */
  existingUsername?: AuthCredentialSummary | null;
  existingSecret?: AuthCredentialSummary | null;
}) {
  function set<K extends keyof AuthProfileConfigInput>(
    key: K,
    fieldValue: AuthProfileConfigInput[K],
  ) {
    onChange({ ...value, [key]: fieldValue });
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <FieldLabel hint="How ZAP logs in: submit a login form, POST JSON credentials, or drive a real browser through an SPA login page.">
            Authentication method
          </FieldLabel>
          <Select
            value={value.authMethod}
            onValueChange={(v) => set("authMethod", v as AuthMethod)}
            disabled={disabled}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {AUTH_METHOD_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <FieldLabel hint="How ZAP tracks the session afterwards: a cookie, a request header (e.g. Bearer token), HTTP auth, or auto-detect.">
            Session management
          </FieldLabel>
          <Select
            value={value.sessionManagement}
            onValueChange={(v) =>
              set("sessionManagement", v as AuthSessionManagement)
            }
            disabled={disabled}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SESSION_MANAGEMENT_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {value.authMethod === "BROWSER" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <FieldLabel hint="The URL of the login page ZAP opens in a real browser to type in the credentials.">
              Login page URL
            </FieldLabel>
            <Input
              placeholder="https://app.example.com/#/login"
              value={value.loginPageUrl ?? ""}
              onChange={(e) => set("loginPageUrl", e.target.value)}
              disabled={disabled}
            />
          </div>
          <div className="space-y-1.5">
            <FieldLabel hint="Which headless browser ZAP drives for the login. Defaults to Firefox headless.">
              Browser (optional)
            </FieldLabel>
            <Input
              placeholder="firefox-headless"
              value={value.browserId ?? ""}
              onChange={(e) => set("browserId", e.target.value)}
              disabled={disabled}
            />
          </div>
          <div className="space-y-1.5">
            <FieldLabel hint="How many seconds ZAP waits for the login page to finish loading before typing the credentials.">
              Login page wait, seconds (optional)
            </FieldLabel>
            <Input
              type="number"
              min={0}
              max={600}
              placeholder="5"
              value={value.loginPageWait ?? ""}
              onChange={(e) =>
                set(
                  "loginPageWait",
                  e.target.value === "" ? undefined : Number(e.target.value),
                )
              }
              disabled={disabled}
            />
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <FieldLabel hint="The endpoint ZAP submits the login request to.">
              Login URL
            </FieldLabel>
            <Input
              placeholder="https://app.example.com/rest/user/login"
              value={value.loginUrl ?? ""}
              onChange={(e) => set("loginUrl", e.target.value)}
              disabled={disabled}
            />
          </div>
          <div className="space-y-1.5">
            <FieldLabel hint="The exact request body ZAP sends to log in. Use the {%username%} and {%password%} placeholders where your app expects the credentials.">
              Login request body
            </FieldLabel>
            <Textarea
              rows={3}
              placeholder={
                value.authMethod === "JSON"
                  ? '{"email":"{%username%}","password":"{%password%}"}'
                  : "email={%username%}&password={%password%}"
              }
              value={value.loginRequestData ?? ""}
              onChange={(e) => set("loginRequestData", e.target.value)}
              disabled={disabled}
            />
            <p className="text-xs text-muted-foreground">
              Must include the literal <code>{"{%username%}"}</code> and{" "}
              <code>{"{%password%}"}</code> placeholders — never a real
              credential.
            </p>
          </div>
        </div>
      )}

      {value.sessionManagement === "HEADER" ? (
        <div className="space-y-1.5">
          <FieldLabel hint="The header ZAP attaches to every request after login. Use {%token%} as the placeholder for the captured token/value.">
            Session header template
          </FieldLabel>
          <Input
            placeholder="Authorization:Bearer {%token%}"
            value={value.sessionHeaders ?? ""}
            onChange={(e) => set("sessionHeaders", e.target.value)}
            disabled={disabled}
          />
        </div>
      ) : null}

      <div className="space-y-1.5">
        <FieldLabel hint="How ZAP proves it is still logged in: check responses/requests for an indicator, poll a URL, or auto-detect.">
          Verification strategy
        </FieldLabel>
        <Select
          value={value.verificationStrategy}
          onValueChange={(v) =>
            set("verificationStrategy", v as AuthVerificationStrategy)
          }
          disabled={disabled}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {VERIFICATION_STRATEGY_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {value.verificationStrategy === "POLL" ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5 sm:col-span-3">
            <FieldLabel hint="A safe, read-only endpoint ZAP periodically requests to confirm the session is still valid — never logout or a destructive action.">
              Poll URL
            </FieldLabel>
            <Input
              placeholder="https://app.example.com/rest/user/whoami"
              value={value.pollUrl ?? ""}
              onChange={(e) => set("pollUrl", e.target.value)}
              disabled={disabled}
            />
            <p className="text-xs text-muted-foreground">
              Must be a safe, read-only GET — never logout or a destructive
              endpoint.
            </p>
          </div>
          <div className="space-y-1.5">
            <FieldLabel hint="How often ZAP polls the verification URL, counted in the unit chosen below.">
              Poll frequency (optional)
            </FieldLabel>
            <Input
              type="number"
              min={1}
              value={value.pollFrequency ?? ""}
              onChange={(e) =>
                set(
                  "pollFrequency",
                  e.target.value === "" ? undefined : Number(e.target.value),
                )
              }
              disabled={disabled}
            />
          </div>
          <div className="space-y-1.5">
            <FieldLabel hint="Whether the poll frequency above is counted in number of requests or in seconds.">
              Poll units (optional)
            </FieldLabel>
            <Select
              value={value.pollUnits ?? ""}
              onValueChange={(v) => set("pollUnits", v)}
              disabled={disabled}
            >
              <SelectTrigger>
                <SelectValue placeholder="requests" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="requests">Requests</SelectItem>
                <SelectItem value="seconds">Seconds</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <FieldLabel hint='Text or pattern that appears only when logged in (e.g. "Log Out"). Helps ZAP confirm it is still authenticated.'>
              Logged-in indicator (optional)
            </FieldLabel>
            <Input
              placeholder="Log Out"
              value={value.loggedInIndicator ?? ""}
              onChange={(e) => set("loggedInIndicator", e.target.value)}
              disabled={disabled}
            />
          </div>
          <div className="space-y-1.5">
            <FieldLabel hint='Text or pattern that appears only when logged out (e.g. "Log In"). Helps ZAP detect if the session drops.'>
              Logged-out indicator (optional)
            </FieldLabel>
            <Input
              placeholder="Log In"
              value={value.loggedOutIndicator ?? ""}
              onChange={(e) => set("loggedOutIndicator", e.target.value)}
              disabled={disabled}
            />
          </div>
        </div>
      )}

      {CREDENTIAL_METHODS.includes(value.authMethod) ? (
        <CredentialSection
          value={value}
          onChange={onChange}
          disabled={disabled}
          existingUsername={existingUsername}
          existingSecret={existingSecret}
        />
      ) : null}
    </div>
  );
}

function CredentialSection({
  value,
  onChange,
  disabled,
  existingUsername,
  existingSecret,
}: {
  value: AuthProfileConfigInput;
  onChange: (value: AuthProfileConfigInput) => void;
  disabled?: boolean;
  existingUsername: AuthCredentialSummary | null;
  existingSecret: AuthCredentialSummary | null;
}) {
  const hasExisting = Boolean(existingUsername?.mode ?? existingSecret?.mode);
  const [editing, setEditing] = React.useState(!hasExisting);
  const [mode, setMode] = React.useState<"simple" | "advanced">(
    existingUsername?.mode === "ENV" ? "advanced" : "simple",
  );

  function clearCredentialFields() {
    onChange({
      ...value,
      username: undefined,
      password: undefined,
      credentialUsernameRef: undefined,
      credentialSecretRef: undefined,
    });
  }

  if (hasExisting && !editing) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-dashed p-3">
        <div className="text-sm">
          <span className="font-medium">Credential: </span>
          {existingUsername?.mode === "MANAGED" ? (
            <span className="text-muted-foreground">
              Managed (encrypted, configured) — password is never displayed.
            </span>
          ) : (
            <span className="font-mono text-xs text-muted-foreground">
              {existingUsername?.ref} / {existingSecret?.ref}
            </span>
          )}
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={() => setEditing(true)}
        >
          Replace credential
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-lg border border-dashed p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ToggleGroup
          type="single"
          size="sm"
          value={mode}
          onValueChange={(v) => {
            if (!v) return;
            setMode(v as "simple" | "advanced");
            clearCredentialFields();
          }}
          disabled={disabled}
        >
          <ToggleGroupItem value="simple">Username &amp; password</ToggleGroupItem>
          <ToggleGroupItem value="advanced">Environment reference</ToggleGroupItem>
        </ToggleGroup>
        {hasExisting ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={disabled}
            onClick={() => {
              setEditing(false);
              clearCredentialFields();
            }}
          >
            Cancel — keep existing credential
          </Button>
        ) : null}
      </div>

      {mode === "simple" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <FieldLabel hint="The username ZAP logs in with. Encrypted before it is ever saved.">
              Username
            </FieldLabel>
            <Input
              autoComplete="off"
              placeholder="alice@example.com"
              value={value.username ?? ""}
              onChange={(e) => onChange({ ...value, username: e.target.value })}
              disabled={disabled}
            />
          </div>
          <div className="space-y-1.5">
            <FieldLabel hint="Encrypted (AES-256-GCM) before it is ever saved. Never stored in plaintext, never shown again after this form closes.">
              Password
            </FieldLabel>
            <Input
              type="password"
              autoComplete="new-password"
              placeholder="••••••••"
              value={value.password ?? ""}
              onChange={(e) => onChange({ ...value, password: e.target.value })}
              disabled={disabled}
            />
          </div>
          <Alert className="border-none bg-transparent p-0 sm:col-span-2">
            <Info className="size-4" />
            <AlertDescription>
              Encrypted (AES-256-GCM) before it is ever saved. The password is
              never returned by the API or shown again after this form closes.
            </AlertDescription>
          </Alert>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <FieldLabel hint='Points to an environment variable already configured on the backend (e.g. "env:MY_VAR") instead of storing the username directly.'>
              Username reference
            </FieldLabel>
            <Input
              placeholder="env:JUICE_SHOP_USERNAME"
              value={value.credentialUsernameRef ?? ""}
              onChange={(e) =>
                onChange({ ...value, credentialUsernameRef: e.target.value })
              }
              disabled={disabled}
            />
          </div>
          <div className="space-y-1.5">
            <FieldLabel hint='Points to an environment variable already configured on the backend (e.g. "env:MY_VAR") instead of storing the password directly.'>
              Password reference
            </FieldLabel>
            <Input
              placeholder="env:JUICE_SHOP_PASSWORD"
              value={value.credentialSecretRef ?? ""}
              onChange={(e) =>
                onChange({ ...value, credentialSecretRef: e.target.value })
              }
              disabled={disabled}
            />
          </div>
          <Alert className="border-none bg-transparent p-0 sm:col-span-2">
            <Info className="size-4" />
            <AlertDescription>
              Advanced mode: points to variables already configured on the
              backend. Use this only when you prefer not to store the
              credential in the database at all.
            </AlertDescription>
          </Alert>
        </div>
      )}
    </div>
  );
}
