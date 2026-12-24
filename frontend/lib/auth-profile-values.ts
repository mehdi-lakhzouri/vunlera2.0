import { z } from "zod";

import type {
  AuthCredentials,
  AuthMethod,
  AuthProfile,
  Target,
} from "@/lib/api/models";
import { judge, readAddress } from "@/lib/target-scope";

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

/** The address that most of a profile's own addresses start with. */
export const originOf = ({ baseUrl }: Pick<Target, "baseUrl">): string =>
  readAddress(baseUrl)?.origin ?? baseUrl;

/** What follows the origin of the target. An address elsewhere stays whole. */
export function toPath(origin: string, address: string): string {
  const starts = address.toLowerCase().startsWith(`${origin.toLowerCase()}/`);
  return starts ? address.slice(origin.length) : address;
}
const toAddress = (origin: string, path: string): string =>
  path.startsWith("/") ? origin + path : path;

const line = (problem: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, problem)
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
      issue("cookies", "Paste them like name=value; other=value, 20 at most.");
    }
  } else {
    if (!username) issue("username", "Type the user name.");
    if (!password) issue("password", "Type the password.");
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
  name: line("Give the profile a name.", 120),
  role: line("Say which role this account has.", 80),
  testIdentity: line("Say whose account it is.", 160),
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
    const origin = originOf(target);

    const checkAddress = (
      name: "loginUrl" | "proofUrl" | "logoutUrl",
      { anyPath = false, fragment = false } = {},
    ) => {
      const text = values[name];
      if (!text) return issue(name, "Type what follows the address of the application, starting with /.");
      if (!fragment && text.includes("#")) {
        return issue(name, "Remove what follows #: it is never sent to the application.");
      }
      if (!/^(\/|https?:\/\/)/i.test(text)) {
        return issue(name, "Start with /, or paste the whole address.");
      }
      const verdict = judge(target.scope, origin, text);
      if (verdict.kind === "UNREADABLE") {
        issue(name, "This address cannot be read. Remove any space, account or double slash.");
      } else if (verdict.kind === "OTHER_ORIGIN") {
        issue(name, `${verdict.origin} is not in the scope of the target. Use one of its addresses, or change the scope.`);
      } else if (!anyPath && verdict.kind === "EXCLUDED") {
        issue(name, `The scope excludes ${verdict.path}. Choose another page, or change the scope.`);
      } else if (!anyPath && verdict.kind === "NOT_INCLUDED") {
        issue(name, "The scope does not include this path. Choose another page, or change the scope.");
      }
    };
    const checkBody = (name: "formBody" | "jsonBody") => {
      const body = values[name];
      if (!body.includes(USERNAME) || !body.includes(PASSWORD)) {
        issue(name, `Put ${USERNAME} and ${PASSWORD} in place of the account: ZAP fills them in.`);
      } else if (name === "jsonBody" && !isJsonObject(body)) {
        issue(name, "This is not valid JSON. Copy it whole, from { to }.");
      }
    };

    if (hasLoginUrl(method)) {
      checkAddress("loginUrl", { fragment: hasBrowser(method) });
    }
    if (hasBrowser(method)) {
      const seconds = Number(values.waitSeconds);
      if (!Number.isInteger(seconds) || seconds < 1 || seconds > 20) {
        issue("waitSeconds", "Choose between 1 and 20 seconds.");
      }
    }
    if (method === "FORM") checkBody("formBody");
    if (method === "JSON") {
      checkBody("jsonBody");
      if (values.session === "TOKEN") {
        if (!/^[\w-]+(\.[\w-]+)*$/.test(values.tokenPath)) {
          issue("tokenPath", "Use names separated by dots, like data.token.");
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
    if (!values.loggedInText) issue("loggedInText", "Copy a text that this page only shows once signed in.");
    if (values.logoutUrl) checkAddress("logoutUrl", { anyPath: true });
    if (isStarted(method, values)) checkCredentials(method, values, issue);
  });

export function toAuthProfileValues(
  target: Pick<Target, "baseUrl">,
  profile?: AuthProfile,
): AuthProfileValues {
  const path = (address = "") => toPath(originOf(target), address);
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
        ? path(configuration.loginUrl)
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
    proofUrl: path(verification?.proofUrl),
    loggedInText: verification?.loggedInText ?? "",
    loggedOutText: verification?.loggedOutText ?? "",
    identityText: verification?.identityText ?? "",
    logoutUrl: path(verification?.logoutUrl ?? undefined),
    ...NO_CREDENTIALS,
  };
}

function toConfiguration(
  values: AuthProfileValues,
  origin: string,
): AuthProfile["configuration"] {
  const { method } = values;
  const loginUrl = toAddress(origin, values.loginUrl);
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
export function toAuthProfileBody(
  target: Pick<Target, "baseUrl">,
  values: AuthProfileValues,
  isNew: boolean,
) {
  const origin = originOf(target);
  return {
    name: values.name,
    role: values.role,
    testIdentity: values.testIdentity,
    configuration: toConfiguration(values, origin),
    verification: {
      proofUrl: toAddress(origin, values.proofUrl),
      loggedInText: values.loggedInText,
      loggedOutText: values.loggedOutText || null,
      identityText: values.identityText || null,
      logoutUrl: toAddress(origin, values.logoutUrl) || null,
    },
    ...(isNew &&
      isStarted(values.method, values) && {
        credentials: toCredentials(values.method, values),
      }),
  };
}
