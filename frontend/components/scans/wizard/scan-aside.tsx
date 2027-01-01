"use client"

import { Hourglass } from "lucide-react"

import { CheckList, type Check } from "@/components/scans/scan-checks"
import { PRESETS, TYPES } from "@/components/scans/scan-meta"
import { ScanPlan } from "@/components/scans/scan-plan"
import { useScanChoices } from "@/components/scans/setting-field"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import type { ScanConfiguration, ScanOptions } from "@/lib/api/models"
import { attacks, longestMinutes, partsOf } from "@/lib/scan-settings"
import { chosenSettings } from "@/lib/scan-values"

/** Beside every step: what the choices made so far add up to. */
export function ScanAside({
  options,
  configuration,
  checks,
}: {
  options: ScanOptions
  /** What the API makes of the choices. Undefined: not known yet. */
  configuration: ScanConfiguration | undefined
  /** Undefined on the step that explains them. */
  checks?: readonly Check[]
}) {
  const choices = useScanChoices()
  const parts = partsOf(chosenSettings(choices, options), choices.type)
  const plan = {
    ...parts,
    authentication: choices.access === "SIGNED_IN",
    apiImport: choices.apiFormat !== "OFF",
    // ZAP cannot sign in its browser with every profile: only the API knows it.
    clientSpider:
      configuration?.clientSpider?.enabled === false
        ? configuration.clientSpider
        : parts.clientSpider,
    ajaxSpider:
      configuration?.ajaxSpider?.enabled === false
        ? configuration.ajaxSpider
        : parts.ajaxSpider,
  }
  const minutes = longestMinutes(plan)

  return (
    <Card className="xl:sticky xl:top-20 xl:max-h-[calc(100svh-9.5rem)] xl:overflow-y-auto">
      <CardHeader>
        <CardTitle className="text-base">What will run</CardTitle>
        <CardDescription className="flex flex-wrap gap-1.5 pt-1">
          <Badge variant="secondary">{TYPES[choices.type].label}</Badge>
          <Badge variant="outline">{PRESETS[choices.preset].label}</Badge>
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <ScanPlan plan={plan} compact />
        {Number.isFinite(minutes) ? (
          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <Hourglass className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>
              The limits add up to{" "}
              <strong className="font-medium text-foreground">{minutes} min</strong>.
              ZAP stops earlier when nothing is left to{" "}
              {attacks(choices.type) ? "try" : "explore"}.
            </span>
          </p>
        ) : null}
      </CardContent>
      {checks ? (
        <CardFooter>
          <div className="w-full">
            <CheckList checks={checks} />
          </div>
        </CardFooter>
      ) : null}
    </Card>
  )
}
