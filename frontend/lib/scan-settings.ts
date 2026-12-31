import type {
  ScanLimit,
  ScanSettings,
  ScanSettingsInput,
  ScanType,
} from "@/lib/api/models"
import { attackChanges } from "@/lib/scan-attack"
import { humanize } from "@/lib/utils"

/*
 * What each parameter of a scan is called and means. Their values, their limits
 * and the presets come from the API: nothing here repeats them.
 */

/** The parts of the settings that this platform runs. */
export type SettingSection =
  | "traditionalSpider"
  | "clientSpider"
  | "ajaxSpider"
  | "passiveScan"
  | "activeScan"

/** Settings, or an effective configuration. Null: not part of this scan. */
export type SectionValues = { [Section in SettingSection]?: object | null }

export interface SettingInfo {
  section: SettingSection
  /** Its name in the section. */
  key: string
  label: string
  /** For the tooltip: what a higher value changes. */
  info: string
  unit: string
  /** How many of the API's units make one of these. */
  scale: number
  /** What it says without a value, for one that may have none. */
  none?: string
}

type Row = readonly [
  key: string,
  label: string,
  unit: string,
  info: string,
  none?: string,
]

const inSection = (section: SettingSection, rows: readonly Row[]) =>
  rows.map(([key, label, unit, info, none]): SettingInfo => ({
    section,
    key,
    label,
    unit,
    info,
    none,
    scale: key.endsWith("Bytes") ? 1024 : 1,
  }))

const TIME_LIMIT = "The spider stops after this time, even if pages are left."
const DEPTH =
  "How many links in a row it follows from the first page. Deeper finds more, and takes longer."
const CHILDREN =
  "How many pages it opens below one page. It keeps long lists, such as a product catalog, from taking all the time."

export const SETTINGS: readonly SettingInfo[] = [
  ...inSection("traditionalSpider", [
    ["maxDurationMinutes", "Time limit", "min", TIME_LIMIT],
    ["maxDepth", "Depth", "links", DEPTH],
    ["maxChildren", "Pages below a page", "pages", CHILDREN],
    [
      "threadCount",
      "Parallel requests",
      "requests",
      "How many requests it sends at once. More is faster, and heavier for the application.",
    ],
    [
      "maxParseSizeBytes",
      "Largest page read",
      "KB",
      "Larger pages are requested, but their links are not followed.",
    ],
  ]),
  ...inSection("clientSpider", [
    ["maxDurationMinutes", "Time limit", "min", TIME_LIMIT],
    ["maxDepth", "Depth", "links", DEPTH],
    ["maxChildren", "Pages below a page", "pages", CHILDREN],
    [
      "browserCount",
      "Browser windows",
      "windows",
      "How many windows explore together. More is faster, and uses more memory on the ZAP machine.",
    ],
  ]),
  ...inSection("ajaxSpider", [
    ["maxDurationMinutes", "Time limit", "min", TIME_LIMIT],
    ["maxDepth", "Depth", "clicks", "How many clicks in a row it makes from the first page."],
    [
      "maxStates",
      "Different pages",
      "pages",
      "It stops after it has seen this many different pages. A page that a click changes counts as another one.",
    ],
    [
      "browserCount",
      "Browser windows",
      "windows",
      "How many windows explore together. More is faster, and uses more memory on the ZAP machine.",
    ],
  ]),
  ...inSection("passiveScan", [
    [
      "maxAlertsPerRule",
      "Alerts per rule",
      "alerts",
      "A rule stops reporting after this many alerts, so that one missing header does not hide the rest.",
    ],
    [
      "maxBodySizeBytes",
      "Largest page analysed",
      "KB",
      "Larger answers of the application are not analysed.",
    ],
    [
      "maxWaitMinutes",
      "Time to finish",
      "min",
      "How long the analysis may continue once the exploration has ended.",
    ],
  ]),
  ...inSection("activeScan", [
    [
      "maxDurationMinutes",
      "Time limit",
      "min",
      "The attack stops after this time, even if rules are left.",
    ],
    [
      "maxRuleDurationMinutes",
      "Time for one rule",
      "min",
      "ZAP goes on to the next rule after this time. It keeps a slow rule from taking all of it.",
    ],
    [
      "threadCount",
      "Parallel attacks",
      "attacks",
      "How many attacks it runs at once. More is faster, and heavier for the application.",
    ],
    [
      "maxAlertsPerRule",
      "Alerts per rule",
      "alerts",
      "ZAP skips the rest of a rule after this many alerts: the same weakness is often everywhere.",
    ],
    [
      "requestsPerSecond",
      "Requests per second",
      "per s",
      "A ceiling for an application that is easily slowed down. The attack takes longer.",
      "No limit",
    ],
  ]),
]

export const settingsOf = (section: SettingSection) =>
  SETTINGS.filter((setting) => setting.section === section)

/** As the API names it: `traditionalSpider.maxDepth`. */
export const settingPath = ({ section, key }: SettingInfo) => `${section}.${key}`

/** The value of a parameter. Undefined: the section is not part of this scan. */
export function settingValue(
  settings: SectionValues,
  { section, key }: SettingInfo,
): number | undefined {
  const values = settings[section] as Record<string, unknown> | null | undefined
  const value = values?.[key]
  return typeof value === "number" ? value : undefined
}

const NUMBER = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 })
const ONE: Record<string, string> = {
  links: "link",
  clicks: "click",
  pages: "page",
  requests: "request",
  windows: "window",
  alerts: "alert",
  attacks: "attack",
}

/** "5 min", "512 KB", "1 window". */
export function formatSetting({ unit, scale }: SettingInfo, value: number): string {
  const shown = value / scale
  return `${NUMBER.format(shown)} ${shown === 1 ? (ONE[unit] ?? unit) : unit}`
}

/** What a parameter says. Undefined: the section is not part of this scan. */
export function settingText(
  settings: SectionValues,
  setting: SettingInfo,
): string | undefined {
  const value = settingValue(settings, setting)
  if (value !== undefined) return formatSetting(setting, value)
  return settings[setting.section] ? setting.none : undefined
}

/** Undefined while the options load: the field then has no bounds to show. */
export function limitOf(limits: readonly ScanLimit[], setting: SettingInfo) {
  const path = settingPath(setting)
  return limits.find(({ field }) => field === path)
}

const SPIDERS = ["traditionalSpider", "clientSpider", "ajaxSpider"] as const

/** What each type of scan does: the API refuses the settings of the other parts. */
const SECTIONS: Record<ScanType, readonly SettingSection[]> = {
  DISCOVERY: SPIDERS,
  BASELINE: [...SPIDERS, "passiveScan"],
  ACTIVE: [...SPIDERS, "activeScan"],
  FULL: [...SPIDERS, "passiveScan", "activeScan"],
}

export const sectionsOf = (type: ScanType) => SECTIONS[type]

const having = (section: SettingSection) => (type: ScanType) =>
  SECTIONS[type].includes(section)

export const analyses = having("passiveScan")
export const attacks = having("activeScan")
export const reportsAlerts = (type: ScanType) => analyses(type) || attacks(type)

type Whole = Pick<ScanSettings, SettingSection>
type Part = {
  [Section in SettingSection]: Section extends "traditionalSpider"
    ? Whole[Section]
    : Whole[Section] | null
}

/** The settings of the parts that a type of scan runs: the others are null. */
export function partsOf(settings: Whole, type: ScanType): Part {
  const { traditionalSpider, clientSpider, ajaxSpider, passiveScan, activeScan } =
    settings
  return {
    traditionalSpider,
    clientSpider,
    ajaxSpider,
    passiveScan: analyses(type) ? passiveScan : null,
    activeScan: attacks(type) ? activeScan : null,
  }
}

/** Whether one of the two spiders that open a browser is on. */
export const usesBrowser = ({
  clientSpider,
  ajaxSpider,
}: Pick<Part, "clientSpider" | "ajaxSpider">) =>
  !!clientSpider?.enabled || !!ajaxSpider?.enabled

const asText = (value: unknown) =>
  JSON.stringify(value instanceof Object ? Object.entries(value).sort() : value)

/** The order of a list says nothing: the API has its own. */
const same = (a: unknown, b: unknown): boolean =>
  Array.isArray(a) && Array.isArray(b)
    ? a.map(asText).sort().join() === b.map(asText).sort().join()
    : a === b

/**
 * What differs from the preset that a customization starts from: the API keeps
 * only that, and an unknown section of this type of scan would be refused.
 */
export function customizationOf(
  settings: ScanSettings,
  start: ScanSettings,
  type: ScanType,
): ScanSettingsInput {
  const changed: Record<string, Record<string, unknown>> = {}
  for (const section of sectionsOf(type)) {
    const values = settings[section] as Record<string, unknown>
    const former = start[section] as Record<string, unknown>
    const differences = Object.entries(values).filter(
      ([key, value]) => !same(value, former[key]),
    )
    if (differences.length > 0) changed[section] = Object.fromEntries(differences)
  }
  return changed as ScanSettingsInput
}

export interface SettingChange {
  /** "Client spider, depth" */
  label: string
  from: string
  to: string
}

export const SECTION_LABELS: Record<SettingSection, string> = {
  traditionalSpider: "Traditional spider",
  clientSpider: "Client spider",
  ajaxSpider: "AJAX spider",
  passiveScan: "Passive analysis",
  activeScan: "Attack",
}

const onOrOff = (enabled: boolean) => (enabled ? "On" : "Off")

/** The same differences, for a person. */
export function changesOf(settings: Part, start: ScanSettings): SettingChange[] {
  const changes: SettingChange[] = []
  for (const section of SPIDERS) {
    const values = settings[section]
    if (!values || values.enabled === start[section].enabled) continue
    changes.push({
      label: SECTION_LABELS[section],
      from: onOrOff(start[section].enabled),
      to: onOrOff(values.enabled),
    })
  }
  const { passiveScan: passive, activeScan: attack } = settings
  if (passive && passive.alertThreshold !== start.passiveScan.alertThreshold) {
    changes.push({
      label: `${SECTION_LABELS.passiveScan}, sensitivity`,
      from: humanize(start.passiveScan.alertThreshold),
      to: humanize(passive.alertThreshold),
    })
  }
  for (const setting of SETTINGS) {
    const { section, label } = setting
    const spider = settings[section] as { enabled?: boolean } | null
    if (spider?.enabled === false) continue
    const from = settingText(start, setting)
    const to = settingText(settings, setting)
    if (!from || !to || from === to) continue
    changes.push({
      label: `${SECTION_LABELS[section]}, ${label.toLowerCase()}`,
      from,
      to,
    })
  }
  if (passive && !same(passive.rules, start.passiveScan.rules)) {
    changes.push({
      label: "Rules with their own sensitivity",
      from: String(start.passiveScan.rules.length || "None"),
      to: String(passive.rules.length || "None"),
    })
  }
  if (attack) changes.push(...attackChanges(attack, start.activeScan))
  return changes
}

/** Minutes that the steps may take together. ZAP often needs less. */
export const longestMinutes = (settings: SectionValues): number =>
  SETTINGS.filter(({ key }) =>
    ["maxDurationMinutes", "maxWaitMinutes"].includes(key),
  ).reduce((total, setting) => {
    const section = settings[setting.section] as
      { enabled?: boolean } | null | undefined
    if (!section || section.enabled === false) return total
    return total + (settingValue(settings, setting) ?? 0)
  }, 0)
