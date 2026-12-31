import type {
  ActiveRule,
  ActiveScanSettings,
  ScanAttackInput,
  ScanBodyFormat,
  ScanParameterLocation,
  ZapPolicyRule,
} from "@/lib/api/models"
import { humanize } from "@/lib/utils"

/*
 * What the options of an attack are called and mean, beyond its numbers. Which ones
 * exist, and their values, come from the API.
 */

interface Named {
  label: string
  hint: string
}

/** In the order of what an application uses most. */
export const INPUTS: Record<ScanAttackInput, Named> = {
  QUERY: { label: "Address parameters", hint: "What follows the ? in an address." },
  POST_DATA: { label: "Forms and bodies", hint: "The fields that a request sends." },
  PLAIN_BODY: { label: "Raw bodies", hint: "A body whose format ZAP does not know." },
  URL_PATH: { label: "Parts of the path", hint: "Each word between two slashes." },
  COOKIES: {
    label: "Cookies",
    hint: "Slower. May end the session of a signed-in scan.",
  },
  HEADERS: { label: "Headers", hint: "Much slower: every request has several." },
}
export const INPUT_VALUES = Object.keys(INPUTS) as ScanAttackInput[]

export const BODY_FORMATS: Record<ScanBodyFormat, string> = {
  JSON: "JSON",
  XML: "XML",
  MULTIPART: "Multipart, as for files",
  ODATA: "OData",
  GWT: "Google Web Toolkit",
  DWR: "Direct Web Remoting",
}
export const BODY_FORMAT_VALUES = Object.keys(BODY_FORMATS) as ScanBodyFormat[]

export const LOCATIONS: Record<ScanParameterLocation, string> = {
  ANY: "Anywhere",
  QUERY: "Address",
  POST_DATA: "Form",
  JSON: "JSON body",
  COOKIE: "Cookie",
  HEADER: "Header",
  URL_PATH: "Path",
}
export const LOCATION_VALUES = Object.keys(LOCATIONS) as ScanParameterLocation[]

export type AttackSwitch = {
  [Key in keyof ActiveScanSettings]: ActiveScanSettings[Key] extends boolean
    ? Key
    : never
}[keyof ActiveScanSettings]

export const SWITCHES: Record<AttackSwitch, Named> = {
  handleAntiCsrfTokens: {
    label: "Renew anti-CSRF tokens",
    hint: "Asks for a fresh token before a request that needs one. ZAP advises a single parallel attack with it.",
  },
  addQueryParameter: {
    label: "Attack pages without a parameter",
    hint: "Adds one to their address, so that ZAP has somewhere to write.",
  },
  scanAllHeaders: {
    label: "Attack the headers everywhere",
    hint: "Also in the requests that have no parameter. Only matters when headers are attacked.",
  },
  scanNullJsonValues: {
    label: "Attack empty JSON values",
    hint: "Also writes its attacks where a JSON body holds null.",
  },
  encodeCookieValues: {
    label: "Encode the cookies",
    hint: "For an application that expects encoded values in its cookies.",
  },
  identifyRequests: {
    label: "Sign each request",
    hint: "Adds a header with the number of the rule, so that the logs of the application tell which one sent it.",
  },
}
export const SWITCH_VALUES = Object.keys(SWITCHES) as AttackSwitch[]

export type Strength = ActiveRule["attackStrength"]
export type Threshold = ActiveRule["alertThreshold"]

export const STRENGTHS: Strength[] = ["LOW", "MEDIUM", "HIGH"]
export const THRESHOLDS: Threshold[] = ["OFF", "LOW", "MEDIUM", "HIGH"]

/** The API accepts no more. */
export const MAX_RULES = 300
export const MAX_EXCLUDED_PARAMETERS = 50

/** Beta and Alpha rules. The policies of ZAP turn them on once they are installed: in a
 * scan, only a person does, one by one. */
export const isExperimental = (maturity: string | null | undefined) =>
  maturity === "beta" || maturity === "alpha" || maturity === "example"

/** Without a word from the user. */
export const runsByDefault = ({
  enabled,
  maturity,
}: Pick<ZapPolicyRule, "enabled" | "maturity">) => enabled && !isExperimental(maturity)

/** DEFAULT: that of the policy, which ZAP does not tell. A scan runs it on MEDIUM. */
export interface RuleLevels {
  attackStrength: ZapPolicyRule["attackStrength"]
  alertThreshold: ZapPolicyRule["alertThreshold"]
}

/** How one rule of the policy runs in this scan. */
export function levelsOf(
  rule: Pick<ZapPolicyRule, "pluginId" | "enabled" | "maturity"> & RuleLevels,
  attack: Pick<ActiveScanSettings, "attackStrength" | "alertThreshold" | "rules">,
): RuleLevels & { changed: boolean } {
  const exception = attack.rules.find(({ pluginId }) => pluginId === rule.pluginId)
  if (exception) return { ...exception, changed: true }
  if (!runsByDefault(rule)) {
    return {
      attackStrength: rule.attackStrength,
      alertThreshold: "OFF",
      changed: false,
    }
  }
  return {
    attackStrength: attack.attackStrength ?? rule.attackStrength,
    alertThreshold: attack.alertThreshold ?? rule.alertThreshold,
    changed: false,
  }
}

const known = <Level extends string>(level: Level | "DEFAULT" | "INSANE") =>
  (level === "DEFAULT" ? "MEDIUM" : level === "INSANE" ? "HIGH" : level) as Level

/** An exception says both levels: the one that was not touched stays as it was. */
export const exceptionOf = (
  pluginId: number,
  { attackStrength, alertThreshold }: RuleLevels,
): ActiveRule => ({
  pluginId,
  attackStrength: known<Strength>(attackStrength),
  alertThreshold: known<Threshold>(alertThreshold),
})

const asIn = (level: string | null) => (level ? humanize(level) : "As in the policy")
const listed = <Value extends string>(
  values: readonly Value[],
  label: (value: Value) => string,
) => (values.length > 0 ? values.map(label).join(", ") : "None")

/** What differs from the attack that a customization starts from, for a person. */
export function attackChanges(attack: ActiveScanSettings, start: ActiveScanSettings) {
  const rows: [label: string, of: (settings: ActiveScanSettings) => string][] = [
    [
      "what is attacked",
      ({ inputs }) =>
        listed(sorted(inputs, INPUT_VALUES), (value) => INPUTS[value].label),
    ],
    [
      "formats",
      ({ bodyFormats }) =>
        listed(sorted(bodyFormats, BODY_FORMAT_VALUES), (value) => BODY_FORMATS[value]),
    ],
    [
      "parameters left alone",
      ({ excludedParameters }) =>
        listed(excludedParameters.map(({ name }) => name).sort(), String),
    ],
    ...SWITCH_VALUES.map((key): (typeof rows)[number] => [
      SWITCHES[key].label.toLowerCase(),
      (settings) => (settings[key] ? "On" : "Off"),
    ]),
    ["strength", ({ attackStrength }) => asIn(attackStrength)],
    ["threshold", ({ alertThreshold }) => asIn(alertThreshold)],
    ["rules of their own", ({ rules }) => String(rules.length || "None")],
  ]
  return rows
    .map(([label, of]) => ({
      label: `Attack, ${label}`,
      from: of(start),
      to: of(attack),
    }))
    .filter(({ from, to }) => from !== to)
}

/** In the order of the screen, whatever the order of the API. */
export const sorted = <Value>(values: readonly Value[], order: readonly Value[]) =>
  order.filter((value) => values.includes(value))
