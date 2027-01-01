import {
  Braces,
  Bug,
  Eye,
  FileCode2,
  Globe,
  KeyRound,
  MousePointerClick,
  PhoneIncoming,
  Sparkles,
  Spline,
  Waypoints,
  type LucideIcon,
} from "lucide-react";

import type { ZapCapabilityName } from "@/lib/api/models";

export type Stage = "SIGN_IN" | "IMPORT" | "EXPLORE" | "OBSERVE" | "ATTACK";

/** The order of a test in ZAP. The first two are not always needed. */
export const STAGES: {
  id: Stage;
  label: string;
  text: string;
  optional: boolean;
}[] = [
  {
    id: "SIGN_IN",
    label: "Sign in",
    text: "Open a session, to see what is behind the login.",
    optional: true,
  },
  {
    id: "IMPORT",
    label: "Learn the API",
    text: "Load its description, so that no operation is missed.",
    optional: true,
  },
  {
    id: "EXPLORE",
    label: "Explore",
    text: "Find the pages, the forms and the addresses.",
    optional: false,
  },
  {
    id: "OBSERVE",
    label: "Observe",
    text: "Look for weaknesses in the traffic, without touching anything.",
    optional: false,
  },
  {
    id: "ATTACK",
    label: "Attack",
    text: "Try known attacks on what was found.",
    optional: false,
  },
];

export const stageOf = (name: ZapCapabilityName) => {
  const index = STAGES.findIndex(({ id }) => id === CAPABILITIES[name].stage);
  return { ...STAGES[index], step: index + 1 };
};

/** What the target receives. */
export const TRAFFIC = {
  NOTHING: { label: "Nothing", text: "It only reads what already went through ZAP." },
  REQUESTS: { label: "Normal requests", text: "The same as those of a visitor." },
  ATTACKS: {
    label: "Attacks",
    text: "Only use it on applications you are allowed to test.",
  },
} as const;

export interface CapabilityMeta {
  label: string;
  icon: LucideIcon;
  stage: Stage;
  /** One line. */
  description: string;
  how: string;
  bestFor: string;
  /** What not to expect from it. */
  limit: string;
  traffic: keyof typeof TRAFFIC;
  /** Drives a real browser, on the machine of ZAP. */
  browser: boolean;
  /** Without it, ZAP counts as degraded. */
  essential: boolean;
  /** Those that the AI engine looks for, in `zap/capabilities.py`. */
  addOns: string[];
  documentationUrl: string;
}

const DOCS = "https://www.zaproxy.org/docs/desktop";

/** Written from the official documentation of each add-on. */
export const CAPABILITIES: Record<ZapCapabilityName, CapabilityMeta> = {
  AUTHENTICATION: {
    label: "Authentication",
    icon: KeyRound,
    stage: "SIGN_IN",
    description: "Signs in, to test what is behind the login.",
    how: "ZAP opens the login page in a browser, or sends the login request, with a test account. It then checks a protected page to know whether the session works.",
    bestFor: "Any application where the interesting pages need an account.",
    limit:
      "It does not get past a CAPTCHA or a second factor that nobody planned for.",
    traffic: "REQUESTS",
    browser: true,
    essential: false,
    addOns: ["authhelper", "selenium"],
    documentationUrl: `${DOCS}/addons/authentication-helper/`,
  },
  AI_AUTHENTICATION: {
    label: "AI sign-in",
    icon: Sparkles,
    stage: "SIGN_IN",
    description: "Lets a model find how to sign in, when nothing else does.",
    how: "At each step, ZAP describes the login page to a language model, which decides what to click, type or select next, until the login succeeds or fails.",
    bestFor: "Login pages with unusual steps, that the other methods do not get through.",
    limit:
      "ZAP calls the model itself, with its own key: the AI budgets of Vunlera do not count it. The model receives the content of the login page.",
    traffic: "REQUESTS",
    browser: true,
    essential: false,
    addOns: ["authhelper", "selenium", "zest", "llm"],
    documentationUrl: `${DOCS}/addons/authentication-helper/ai-auth/`,
  },
  OPENAPI_IMPORT: {
    label: "OpenAPI import",
    icon: FileCode2,
    stage: "IMPORT",
    description: "Learns a REST API from its description.",
    how: "A scan gives ZAP an OpenAPI (Swagger) definition, version 2.0, 3.0 or 3.1, and ZAP calls the operations that are inside the scope.",
    bestFor: "REST APIs: no page links to their operations, so a spider misses them.",
    limit:
      "It does not generate XML content. ZAP must accept files: an administrator turns on its file transfer.",
    traffic: "REQUESTS",
    browser: false,
    essential: false,
    addOns: ["openapi"],
    documentationUrl: `${DOCS}/addons/openapi-support/`,
  },
  GRAPHQL_IMPORT: {
    label: "GraphQL import",
    icon: Braces,
    stage: "IMPORT",
    description: "Learns a GraphQL API from its schema.",
    how: "A scan gives ZAP the address of the API. ZAP asks for its schema, generates queries from it and sends them.",
    bestFor: "GraphQL APIs, where a single address hides every operation.",
    limit: "The API must publish its schema. ZAP calls it as an anonymous visitor.",
    traffic: "REQUESTS",
    browser: false,
    essential: false,
    addOns: ["graphql"],
    documentationUrl: `${DOCS}/addons/graphql-support/`,
  },
  SOAP_IMPORT: {
    label: "SOAP import",
    icon: Globe,
    stage: "IMPORT",
    description: "Learns a SOAP service from its WSDL.",
    how: "A scan gives ZAP a WSDL file, and ZAP calls the SOAP operations that are inside the scope.",
    bestFor: "SOAP services, often found in older or internal systems.",
    limit:
      "ZAP calls the service as an anonymous visitor, and must accept files: an administrator turns on its file transfer.",
    traffic: "REQUESTS",
    browser: false,
    essential: false,
    addOns: ["soap"],
    documentationUrl: `${DOCS}/addons/soap-support/`,
  },
  TRADITIONAL_SPIDER: {
    label: "Spider",
    icon: Spline,
    stage: "EXPLORE",
    description: "Follows the links of HTML pages.",
    how: "Starting from one address, ZAP reads each page, notes its links and forms, then visits them in turn.",
    bestFor: "Sites whose pages are built by the server, and a quick first pass on any other.",
    limit: "It does not run JavaScript, so it misses what a script adds to the page.",
    traffic: "REQUESTS",
    browser: false,
    essential: true,
    addOns: ["spider"],
    documentationUrl: `${DOCS}/addons/spider/`,
  },
  AJAX_SPIDER: {
    label: "Ajax spider",
    icon: MousePointerClick,
    stage: "EXPLORE",
    description: "Clicks through the application in a real browser.",
    how: "ZAP drives a browser with Crawljax, a crawler made for pages that change without reloading. It works best together with the spider.",
    bestFor: "Applications that load their content with JavaScript.",
    limit: "Slower than the client spider, which ZAP recommends first. A custom scan can use both.",
    traffic: "REQUESTS",
    browser: true,
    essential: false,
    addOns: ["spiderAjax", "selenium"],
    documentationUrl: `${DOCS}/addons/ajax-spider/`,
  },
  CLIENT_SPIDER: {
    label: "Client spider",
    icon: Waypoints,
    stage: "EXPLORE",
    description: "Explores what JavaScript builds in the page.",
    how: "ZAP drives a browser that has its own extension. It sees the page as the browser built it, and finds content that the Ajax spider cannot.",
    bestFor: "Modern web applications. It is the one that ZAP recommends for them.",
    limit: "It opens real browsers: it needs more time and memory than the spider.",
    traffic: "REQUESTS",
    browser: true,
    essential: false,
    addOns: ["client", "selenium"],
    documentationUrl: `${DOCS}/addons/client-side-integration/spider/`,
  },
  PASSIVE_SCAN: {
    label: "Passive scan",
    icon: Eye,
    stage: "OBSERVE",
    description: "Reads the answers without sending an attack.",
    how: "ZAP runs its passive rules on every request and answer that goes through it, while the application is explored.",
    bestFor: "A first look that disturbs nothing: missing headers, cookies, leaked details.",
    limit: "It only knows the pages that were visited.",
    traffic: "NOTHING",
    browser: false,
    essential: true,
    addOns: ["pscan", "pscanrules"],
    documentationUrl: `${DOCS}/addons/passive-scanner/`,
  },
  ACTIVE_SCAN: {
    label: "Active scan",
    icon: Bug,
    stage: "ATTACK",
    description: "Sends attacks to confirm weaknesses.",
    how: "ZAP sends known attacks to each address and field that was found. A policy says which rules run, and how hard.",
    bestFor: "Weaknesses that only show when provoked, such as injections.",
    limit:
      "It does not find flaws in the logic of an application, such as a broken access control. Those need a manual test.",
    traffic: "ATTACKS",
    browser: false,
    essential: true,
    addOns: ["ascanrules"],
    documentationUrl: `${DOCS}/start/features/ascan/`,
  },
  CALLBACKS: {
    label: "Callbacks",
    icon: PhoneIncoming,
    stage: "ATTACK",
    description: "Finds the weaknesses that only show when the application calls a server.",
    how: "Some attacks ask the application to call a server that ZAP listens to. A call that arrives reveals the weakness, even when the answer of the application shows nothing.",
    bestFor: "Server-side request forgery, external XML entities and Log4Shell.",
    limit:
      "The application must be able to reach the server. When no call arrives, nothing is proven. Log4Shell needs a public server.",
    traffic: "ATTACKS",
    browser: false,
    essential: false,
    addOns: ["oast"],
    documentationUrl: `${DOCS}/addons/oast-support/`,
  },
};

export const capabilityHref = (name: ZapCapabilityName) =>
  `/zap/capabilities/${name.toLowerCase().replaceAll("_", "-")}`;

/** From the last part of its address. Undefined when it leads to nothing. */
export const capabilityOf = (slug: string) =>
  (Object.keys(CAPABILITIES) as ZapCapabilityName[]).find((name) =>
    capabilityHref(name).endsWith(`/${slug}`),
  );
