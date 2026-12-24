import { z } from "zod";

import type {
  AuthCredentials,
  AuthMethod,
  AuthProfile,
  Target,
} from "@/lib/api/models";
import { judge } from "@/lib/target-scope";

/** The default first, the last resort last. */
export const METHOD_VALUES = [
  "BROWSER",
  "FORM",
  "JSON",
  "HTTP",
  "MANUAL",
  "AI_ASSISTED",
] as const satisfies readonly AuthMethod[];

export const USERNAME = "{%username%}";
export const PASSWORD = "{%password%}";

const line = (label: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required.`)
    .max(max, `Use at most ${max} characters.`);

const marker = z
  .string()
  .trim()
  .max(200, "Use at most 200 characters.")
  .refine((text) => text === "" || text.length >= 3, "Use at least 3 characters.");

/** Written once and never read again, so empty when a profile is edited. */
const credentialFields = {
  username: z.string().max(200, "Use at most 200 characters."),
  password: z.string().max(500, "Use at most 500 characters."),
  cookies: z.string(),
  dedicatedAccount: z.boolean(),
};
const credentialObject = z.object(credentialFields);
export type CredentialValues = z.infer<typeof credentialObject>;

export const NO_CREDENTIALS: CredentialValues = {
  username: "",
  password: "",
  cookies: "",
  dedicatedAccount: false,
};

/** A `Cookie` header, as browsers copy it. Null: it cannot be read. */
export function readCookies(text: string) {
  const cookies = text
    .replace(/^\s*cookie:/i, "")
    .split(";")
    .map((pair) => pair.trim())
    .filter(Boolean)
    .map((pair) => {
      const equal = pair.indexOf("=");
      return { name: pair.slice(0, Math.max(equal, 0)), value: pair.slice(equal + 1) };
    });
  const readable = cookies.every(
    ({ name, value }) =>
      /^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,120}$/.test(name) &&
      /^[!-~]{0,4096}$/.test(value),
  );
  return readable && cookies.length > 0 && cookies.length <= 20 ? cookies : null;
}

type Issue = (path: string, message: string) => void;

function checkCredentials(
  method: AuthMethod,
  { username, password, cookies, dedicatedAccount }: CredentialValues,
  issue: Issue,
) {
  if (method === "MANUAL") {
    if (!readCookies(cookies)) {
      issue("cookies", "Paste them as name=value; name=value, 20 at most.");
    }
  } else {
    if (!username) issue("username", "User name is required.");
    if (!password) issue("password", "Password is required.");
  }
  if (!dedicatedAccount) {
    issue("dedicatedAccount", "Only an account made for tests can be used.");
  }
}

const isStarted = (method: AuthMethod, values: CredentialValues): boolean =>
  values.dedicatedAccount ||
  (method === "MANUAL"
    ? values.cookies !== ""
    : values.username !== "" || values.password !== "");

export const credentialsSchema = (method: AuthMethod) =>
  credentialObject.superRefine((values, context) =>
    checkCredentials(method, values, (path, message) =>
      context.addIssue({ code: "custom", path: [path], message }),
    ),
  );

export const toCredentials = (
  method: AuthMethod,
  { username, password, cookies }: CredentialValues,
): AuthCredentials => ({
  dedicatedAccount: true,
  ...(method === "MANUAL"
    ? { cookies: readCookies(cookies) ?? [] }
    : { username, password }),
});

/** Which fields a method needs, besides the proof. */
export const hasLoginUrl = (method: AuthMethod): boolean =>
  method !== "HTTP" && method !== "MANUAL";
export const hasBrowser = (method: AuthMethod): boolean =>
  method === "BROWSER" || method === "AI_ASSISTED";

const profileObject = z.object({
  name: line("Name", 120),
  role: line("Role", 80),
  testIdentity: line("Test account", 160),
  method: z.enum(METHOD_VALUES),
  loginUrl: z.string().trim().max(500, "Use at most 500 characters."),
  waitSeconds: z.string(),
  realm: z.string().trim().max(120, "Use at most 120 characters."),
  formBody: z.string().max(2000, "Use at most 2000 characters."),
  jsonBody: z.string().max(2000, "Use at most 2000 characters."),
  /** Where a JSON sign-in keeps its session. */
  session: z.enum(["COOKIES", "TOKEN"]),
  tokenPath: z.string().trim().max(120, "Use at most 120 characters."),
  tokenHeader: z.string().trim().max(60, "Use at most 60 characters."),
  /** Not trimmed: "Bearer " ends with a space. */
  tokenPrefix: z.string().max(20, "Use at most 20 characters."),
  hint: z.string().trim().max(300, "Use at most 300 characters."),
  proofUrl: z.string().trim().max(500, "Use at most 500 characters."),
  loggedInText: marker,
  loggedOutText: marker,
  identityText: marker,
  logoutUrl: z.string().trim().max(500, "Use at most 500 characters."),
  ...credentialFields,
});
export type AuthProfileValues = z.infer<typeof profileObject>;

function isJsonObject(text: string): boolean {
  try {
    const content: unknown = JSON.parse(text);
    return typeof content === "object" && content !== null && !Array.isArray(content);
  } catch {
    return false;
  }
}

/** The rules of the API that a person can break, said before anything is sent. */
export const authProfileSchema = (target: Target) =>
  profileObject.superRefine((values, context) => {
    const issue: Issue = (path, message) =>
      context.addIssue({ code: "custom", path: [path], message });
    const { method } = values;

    const checkAddress = (
      name: "loginUrl" | "proofUrl" | "logoutUrl",
      { anyPath = false, fragment = false } = {},
    ) => {
      const text = values[name];
      if (!text) return issue(name, "Address is required.");
      if (!fragment && text.includes("#")) {
        return issue(name, "Remove the # part: it is never sent to a server.");
      }
      if (!/^https?:\/\//i.test(text)) {
        return issue(name, "Start with http:// or https://.");
      }
      const verdict = judge(target.scope, "", text);
      if (verdict.kind === "UNREADABLE") {
        issue(name, "This address cannot be read. Remove credentials and spaces.");
      } else if (verdict.kind === "OTHER_ORIGIN") {
        issue(name, `${verdict.origin} is not in the scope of the target.`);
      } else if (!anyPath && verdict.kind === "EXCLUDED") {
        issue(name, `The scope excludes ${verdict.path}.`);
      } else if (!anyPath && verdict.kind === "NOT_INCLUDED") {
        issue(name, "This path is not in the scope of the target.");
      }
    };
    const checkBody = (name: "formBody" | "jsonBody") => {
      const body = values[name];
      if (!body.includes(USERNAME) || !body.includes(PASSWORD)) {
        issue(name, `Keep ${USERNAME} and ${PASSWORD}: ZAP fills them in.`);
      } else if (name === "jsonBody" && !isJsonObject(body)) {
        issue(name, "This is not a JSON object.");
      }
    };

    if (hasLoginUrl(method)) {
      checkAddress("loginUrl", { fragment: hasBrowser(method) });
    }
    if (hasBrowser(method)) {
      const seconds = Number(values.waitSeconds);
      if (!Number.isInteger(seconds) || seconds < 1 || seconds > 20) {
        issue("waitSeconds", "Between 1 and 20.");
      }
    }
    if (method === "FORM") checkBody("formBody");
    if (method === "JSON") {
      checkBody("jsonBody");
      if (values.session === "TOKEN") {
        if (!/^[\w-]+(\.[\w-]+)*$/.test(values.tokenPath)) {
          issue("tokenPath", "Write it like data.token.");
        }
        if (!/^[A-Za-z0-9-]+$/.test(values.tokenHeader)) {
          issue("tokenHeader", "Use letters, digits and dashes.");
        }
        if (!/^[\w -]*$/.test(values.tokenPrefix)) {
          issue("tokenPrefix", "Use letters, digits, spaces and dashes.");
        }
      }
    }

    checkAddress("proofUrl");
    if (!values.loggedInText) issue("loggedInText", "A text is required.");
    if (values.logoutUrl) checkAddress("logoutUrl", { anyPath: true });
    if (isStarted(method, values)) checkCredentials(method, values, issue);
  });

export function toAuthProfileValues(profile?: AuthProfile): AuthProfileValues {
  const configuration = profile?.configuration;
  const verification = profile?.verification;
  const json = configuration?.method === "JSON" ? configuration : undefined;
  const browser =
    configuration?.method === "BROWSER" || configuration?.method === "AI_ASSISTED"
      ? configuration
      : undefined;
  return {
    name: profile?.name ?? "",
    role: profile?.role ?? "",
    testIdentity: profile?.testIdentity ?? "",
    method: profile?.method ?? "BROWSER",
    loginUrl:
      configuration && "loginUrl" in configuration
        ? configuration.loginUrl
        : "",
    waitSeconds: String(browser?.waitSeconds ?? 5),
    realm: configuration?.method === "HTTP" ? configuration.realm : "",
    formBody:
      configuration?.method === "FORM"
        ? configuration.requestBody
        : `username=${USERNAME}&password=${PASSWORD}`,
    jsonBody:
      json?.requestBody ??
      `{"username": "${USERNAME}", "password": "${PASSWORD}"}`,
    session: json?.tokenPath ? "TOKEN" : "COOKIES",
    tokenPath: json?.tokenPath ?? "",
    tokenHeader: json?.tokenHeader ?? "Authorization",
    tokenPrefix: json?.tokenPrefix ?? "Bearer ",
    hint: configuration?.method === "AI_ASSISTED" ? configuration.hint : "",
    proofUrl: verification?.proofUrl ?? "",
    loggedInText: verification?.loggedInText ?? "",
    loggedOutText: verification?.loggedOutText ?? "",
    identityText: verification?.identityText ?? "",
    logoutUrl: verification?.logoutUrl ?? "",
    ...NO_CREDENTIALS,
  };
}

function toConfiguration(values: AuthProfileValues): AuthProfile["configuration"] {
  const { method, loginUrl } = values;
  const waitSeconds = Number(values.waitSeconds);
  switch (method) {
    case "BROWSER":
      return { method, loginUrl, waitSeconds };
    case "AI_ASSISTED":
      return { method, loginUrl, waitSeconds, hint: values.hint };
    case "HTTP":
      return { method, realm: values.realm };
    case "FORM":
      return { method, loginUrl, requestBody: values.formBody };
    case "MANUAL":
      return { method };
    case "JSON": {
      const token = values.session === "TOKEN";
      return {
        method,
        loginUrl,
        requestBody: values.jsonBody,
        tokenPath: token ? values.tokenPath : null,
        tokenHeader: token ? values.tokenHeader : "Authorization",
        tokenPrefix: token ? values.tokenPrefix : "Bearer ",
      };
    }
  }
}

/** Credentials only leave with a new profile. */
export function toAuthProfileBody(values: AuthProfileValues, isNew: boolean) {
  return {
    name: values.name,
    role: values.role,
    testIdentity: values.testIdentity,
    configuration: toConfiguration(values),
    verification: {
      proofUrl: values.proofUrl,
      loggedInText: values.loggedInText,
      loggedOutText: values.loggedOutText || null,
      identityText: values.identityText || null,
      logoutUrl: values.logoutUrl || null,
    },
    ...(isNew &&
      isStarted(values.method, values) && {
        credentials: toCredentials(values.method, values),
      }),
  };
}
