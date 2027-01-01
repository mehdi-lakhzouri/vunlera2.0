import { z } from "zod"

import type { ScanBody } from "@/lib/api/scans"
import type {
  ApiFormat,
  Scan,
  ScanLimit,
  ScanOptions,
  ScanPreset,
  ScanSettings,
  ScanType,
} from "@/lib/api/models"
import {
  attacks,
  customizationOf,
  formatSetting,
  limitOf,
  reportsAlerts,
  sectionsOf,
  SETTINGS,
  settingValue,
  usesBrowser,
} from "@/lib/scan-settings"
import { formatDate, humanize } from "@/lib/utils"

/** The label travels with the id, as in the pickers. */
interface Place {
  id: string
  label: string
  hint?: string
}

/** A file that the API holds, for one target. */
export interface ApiFile {
  id: string
  format: ApiFormat
  targetId: string
  /** Empty: only the API knows it. */
  name: string
}

export interface ScanValues {
  /** Empty: `suggestedName`. */
  name: string
  project: Place | null
  target: Place | null
  /** Whether ZAP signs in first, with a profile of the target. */
  access: "ANONYMOUS" | "SIGNED_IN"
  authProfileId: string | null
  type: ScanType
  /** What an attack tries. */
  policyId: string | null
  preset: ScanPreset
  /** Of CUSTOM. The other presets have their own, which nobody changes. */
  settings: ScanSettings
  /** The API that ZAP calls too. */
  apiFormat: "OFF" | ApiFormat
  apiSource: "FILE" | "ADDRESS"
  apiAddress: string
  apiFile: ApiFile | null
  /** Whether ZAP may call what changes data. */
  apiWrites: boolean
  /** What the agent analyses once the scan is over. Off, unless somebody asks for it. */
  autoAnalysis: "OFF" | "ALL" | "MAXIMUM"
  /** Of MAXIMUM, the most serious first. */
  maxFindings: number
  /** The user may test this application. Never sent: the API checks the scope. */
  authorised: boolean
}

const NAME_MAX = 120
const FIRST_MAXIMUM = 20

/** From the API, as the other bounds. */
export const analysisLimit = (limits: readonly ScanLimit[]) =>
  limits.find(({ field }) => field === "autoAnalysis.maxFindings")

/** The bounds are those of the API, so that they cannot differ from it. */
export const scanSchema = ({ limits }: Pick<ScanOptions, "limits">) =>
  z.custom<ScanValues>().superRefine((values, context) => {
    const { name, project, target, type, preset, settings } = values
    const refuse = (path: string, message: string) =>
      context.addIssue({ code: "custom", path: path.split("."), message })

    if (name.trim().length > NAME_MAX) {
      refuse("name", `Use at most ${NAME_MAX} characters.`)
    }
    if (!project) refuse("project", "Choose a project.")
    if (!target) refuse("target", "Choose a target.")
    if (values.access === "SIGNED_IN" && !values.authProfileId) {
      refuse("authProfileId", "Choose the profile that signs in.")
    }
    if (attacks(type) && !values.policyId) {
      refuse("policyId", "Choose a policy: it says what the attack tries.")
    }
    if (readsApiFile(values)) {
      if (!toApiImport(values)?.descriptionId) refuse("apiFile", "Choose the file.")
    } else if (values.apiFormat !== "OFF" && !isWebAddress(values.apiAddress)) {
      refuse("apiAddress", "Enter an address that starts with http:// or https://.")
    }
    const bounds = analysisLimit(limits)
    if (reportsAlerts(type) && values.autoAnalysis === "MAXIMUM" && bounds) {
      const { minimum, maximum } = bounds
      const most = values.maxFindings
      if (!Number.isInteger(most) || most < minimum || most > maximum) {
        refuse("maxFindings", `From ${minimum} to ${maximum} findings.`)
      }
    }
    if (preset !== "CUSTOM") return

    const { traditionalSpider, activeScan } = settings
    if (!traditionalSpider.enabled && !usesBrowser(settings)) {
      refuse(
        "settings.traditionalSpider.enabled",
        "Keep at least one spider: without it, there is nothing to look at.",
      )
    }
    if (attacks(type) && activeScan.inputs.length === 0) {
      refuse("settings.activeScan.inputs", "Choose at least one place to attack.")
    }
    for (const setting of SETTINGS) {
      const { section, key } = setting
      if (!sectionsOf(type).includes(section)) continue
      const values = settings[section]
      if ("enabled" in values && !values.enabled) continue
      const limit = limitOf(limits, setting)
      const value = settingValue(settings, setting)
      if (!limit || (value === undefined && setting.none)) continue
      const { minimum, maximum } = limit
      if (
        value === undefined ||
        !Number.isInteger(value) ||
        value < minimum ||
        value > maximum
      ) {
        refuse(
          `settings.${section}.${key}`,
          `From ${formatSetting(setting, minimum)} to ${formatSetting(setting, maximum)}.`,
        )
      }
    }
  })

const isWebAddress = (text: string) =>
  /^https?:\/\/[^/]/i.test(text.trim()) && URL.canParse(text.trim())

type ApiChoice = Pick<
  ScanValues,
  "target" | "apiFormat" | "apiSource" | "apiAddress" | "apiFile" | "apiWrites"
>

/** ZAP keeps nothing of a GraphQL API that a file describes: it has an address only. */
export const readsApiFile = ({
  apiFormat,
  apiSource,
}: Pick<ScanValues, "apiFormat" | "apiSource">) =>
  apiSource === "FILE" && (apiFormat === "OPENAPI" || apiFormat === "SOAP")

/** Null: only what the spiders find. */
export function toApiImport(values: ApiChoice): Scan["apiImport"] {
  const { target, apiFormat: format, apiAddress, apiFile, apiWrites } = values
  if (format === "OFF") return null
  const fromFile = readsApiFile(values)
  // One of another target or format was chosen before the target or the format changed.
  const usable = apiFile?.format === format && apiFile.targetId === target?.id
  return {
    format,
    address: fromFile ? null : apiAddress.trim(),
    descriptionId: fromFile && usable ? apiFile.id : null,
    allowWrites: apiWrites,
  }
}

/** What a draft, or a former scan of the same target, had chosen. */
const apiValuesOf = (scan: Scan | undefined): Omit<ApiChoice, "target"> => {
  const { format = "OFF", address, descriptionId, allowWrites } = scan?.apiImport ?? {}
  return {
    apiFormat: format,
    apiSource: address ? "ADDRESS" : "FILE",
    apiAddress: address ?? "",
    apiFile:
      scan && descriptionId && format !== "OFF"
        ? { id: descriptionId, format, targetId: scan.targetId, name: "" }
        : null,
    apiWrites: allowWrites ?? false,
  }
}

const settingsFor = ({ presets }: ScanOptions, preset: ScanPreset) => {
  const found = presets.find((option) => option.preset === preset)
  if (!found) throw new Error(`The API has no preset ${preset}.`)
  return found.settings
}

/** The settings that a scan would run with. */
export const chosenSettings = (
  { preset, settings }: Pick<ScanValues, "preset" | "settings">,
  options: ScanOptions,
): ScanSettings => (preset === "CUSTOM" ? settings : settingsFor(options, preset))

/** Where a customization starts from. */
export const startingSettings = (options: ScanOptions) => settingsFor(options, "CUSTOM")

/** A new scan, a draft to finish, or a copy of a former scan. */
export function toScanValues(
  options: ScanOptions,
  {
    project = null,
    target = null,
    scan,
    copied = false,
  }: {
    project?: Place | null
    target?: Place | null
    scan?: Scan
    copied?: boolean
  } = {},
): ScanValues {
  return {
    name: scan && !copied ? scan.name : "",
    project,
    target,
    access: scan?.authProfileId ? "SIGNED_IN" : "ANONYMOUS",
    authProfileId: scan?.authProfileId ?? null,
    // Even when it cannot run now: the form says why, and a draft must not change by itself.
    type: scan?.type ?? "BASELINE",
    policyId: scan?.policyId ?? null,
    preset: scan?.preset ?? "BALANCED",
    settings: scan?.customization ?? startingSettings(options),
    ...apiValuesOf(scan),
    autoAnalysis: !scan?.autoAnalysis
      ? "OFF"
      : scan.autoAnalysis.maxFindings === null
        ? "ALL"
        : "MAXIMUM",
    maxFindings: scan?.autoAnalysis?.maxFindings ?? FIRST_MAXIMUM,
    authorised: false,
  }
}

export const suggestedName = (type: ScanType): string =>
  `${humanize(type)} scan, ${formatDate(new Date().toISOString())}`

/** Null: nothing starts by itself. */
export const toAutoAnalysis = ({
  type,
  autoAnalysis,
  maxFindings,
}: Pick<ScanValues, "type" | "autoAnalysis" | "maxFindings">): Scan["autoAnalysis"] =>
  autoAnalysis === "OFF" || !reportsAlerts(type)
    ? null
    : { maxFindings: autoAnalysis === "ALL" ? null : maxFindings }

/** What the preview and the save have in common. */
export function toChoices(
  values: ScanValues,
  options: ScanOptions,
): Omit<ScanBody, "name"> {
  const { type, preset, settings, policyId, access, authProfileId } = values
  return {
    type,
    preset,
    // Null, and not left out: a draft may have had one.
    policyId: attacks(type) ? policyId : null,
    authProfileId: access === "SIGNED_IN" ? authProfileId : null,
    customization:
      preset === "CUSTOM"
        ? customizationOf(settings, startingSettings(options), type)
        : null,
    apiImport: toApiImport(values),
    autoAnalysis: toAutoAnalysis(values),
  }
}

export const toScanBody = (values: ScanValues, options: ScanOptions): ScanBody => ({
  name: values.name.trim() || suggestedName(values.type),
  ...toChoices(values, options),
})
