import type {
  PassiveRule,
  ScanLimit,
  ScanSettings,
  ScanSettingsInput,
  ScanType,
} from "@/lib/api/models"

/*
 * What each parameter of a scan is called and means. Their values, their limits
 * and the presets come from the API: nothing here repeats them.
 */

/** The parts of the settings that this platform runs. */
export type SettingSection = "traditionalSpider" | "clientSpider" | "passiveScan"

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
}

type Row = readonly [key: string, label: string, unit: string, info: string]

const inSection = (section: SettingSection, rows: readonly Row[]) =>
  rows.map(([key, label, unit, info]): SettingInfo => ({
    section,
    key,
    label,
    unit,
    info,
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
]

export const settingsOf = (section: SettingSection) =>
  SETTINGS.filter((setting) => setting.section === section)

/** As the API names it: `traditionalSpider.maxDepth`. */
export const settingPath = ({ section, key }: SettingInfo) => `${section}.${key}`

/** The value of a parameter. Undefined: the section is not part of this scan. */
export function settingValue(
  settings: { [Section in SettingSection]?: object | null },
  { section, key }: SettingInfo,
): number | undefined {
  const values = settings[section] as Record<string, unknown> | null | undefined
  const value = values?.[key]
  return typeof value === "number" ? value : undefined
}

const NUMBER = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 })
const ONE: Record<string, string> = {
  links: "link",
  pages: "page",
  requests: "request",
  windows: "window",
  alerts: "alert",
}

/** "5 min", "512 KB", "1 window". */
export function formatSetting({ unit, scale }: SettingInfo, value: number): string {
  const shown = value / scale
  return `${NUMBER.format(shown)} ${shown === 1 ? (ONE[unit] ?? unit) : unit}`
}

/** Undefined while the options load: the field then has no bounds to show. */
export function limitOf(limits: readonly ScanLimit[], setting: SettingInfo) {
  const path = settingPath(setting)
  return limits.find(({ field }) => field === path)
}

/** Only discovery leaves the pages alone. */
export const analyses = (type: ScanType): boolean => type !== "DISCOVERY"

export const sectionsOf = (type: ScanType): SettingSection[] => [
  "traditionalSpider",
  "clientSpider",
  ...(analyses(type) ? (["passiveScan"] as const) : []),
]

const sameRules = (a: readonly PassiveRule[], b: readonly PassiveRule[]) =>
  a.length === b.length &&
  a.every(({ pluginId, alertThreshold }) =>
    b.some(
      (rule) => rule.pluginId === pluginId && rule.alertThreshold === alertThreshold,
    ),
  )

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
    const differences = Object.entries(values).filter(([key, value]) =>
      key === "rules"
        ? !sameRules(value as PassiveRule[], former[key] as PassiveRule[])
        : value !== former[key],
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

const SECTION_LABELS: Record<SettingSection, string> = {
  traditionalSpider: "Traditional spider",
  clientSpider: "Client spider",
  passiveScan: "Passive analysis",
}

const onOrOff = (enabled: boolean) => (enabled ? "On" : "Off")
const lower = (value: string) => value.charAt(0) + value.slice(1).toLowerCase()

/** The same differences, for a person. */
export function changesOf(
  settings: { [Section in SettingSection]: object | null },
  start: ScanSettings,
): SettingChange[] {
  const changes: SettingChange[] = []
  for (const section of ["traditionalSpider", "clientSpider"] as const) {
    const values = settings[section] as { enabled: boolean } | null
    if (!values || values.enabled === start[section].enabled) continue
    changes.push({
      label: SECTION_LABELS[section],
      from: onOrOff(start[section].enabled),
      to: onOrOff(values.enabled),
    })
  }
  const passive = settings.passiveScan as ScanSettings["passiveScan"] | null
  if (passive && passive.alertThreshold !== start.passiveScan.alertThreshold) {
    changes.push({
      label: `${SECTION_LABELS.passiveScan}, sensitivity`,
      from: lower(start.passiveScan.alertThreshold),
      to: lower(passive.alertThreshold),
    })
  }
  for (const setting of SETTINGS) {
    const { section, label } = setting
    const spider = settings[section] as { enabled?: boolean } | null
    if (spider?.enabled === false) continue
    const from = settingValue(start, setting)
    const to = settingValue(settings, setting)
    if (from === undefined || to === undefined || from === to) continue
    changes.push({
      label: `${SECTION_LABELS[section]}, ${label.toLowerCase()}`,
      from: formatSetting(setting, from),
      to: formatSetting(setting, to),
    })
  }
  if (passive && !sameRules(passive.rules, start.passiveScan.rules)) {
    const { length } = passive.rules
    changes.push({
      label: "Rules with their own sensitivity",
      from: String(start.passiveScan.rules.length || "None"),
      to: String(length || "None"),
    })
  }
  return changes
}

/** Minutes that the steps may take together. ZAP often needs less. */
export const longestMinutes = (settings: {
  [Section in SettingSection]: object | null
}): number =>
  SETTINGS.filter(({ key }) => /Duration|Wait/.test(key)).reduce((total, setting) => {
    const section = settings[setting.section] as { enabled?: boolean } | null
    if (!section || section.enabled === false) return total
    return total + (settingValue(settings, setting) ?? 0)
  }, 0)
