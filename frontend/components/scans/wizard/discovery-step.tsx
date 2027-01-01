"use client"

import { Controller, useFormContext } from "react-hook-form"

import { STEPS } from "@/components/scans/scan-meta"
import {
  SettingFields,
  SettingList,
  useScanChoices,
} from "@/components/scans/setting-field"
import { ApiCard } from "@/components/scans/wizard/api-card"
import { PresetChoice, PresetNotice } from "@/components/scans/wizard/customise"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { FieldError } from "@/components/ui/field"
import { Switch } from "@/components/ui/switch"
import type { ScanOptions } from "@/lib/api/models"
import { chosenSettings, type ScanValues } from "@/lib/scan-values"

const SPIDERS = [
  {
    section: "traditionalSpider",
    step: "TRADITIONAL_SPIDER",
    title: "Traditional spider",
    text: "Reads the HTML and follows its links. Quick, and blind to what JavaScript adds.",
  },
  {
    section: "clientSpider",
    step: "CLIENT_SPIDER",
    title: "Client spider",
    text: "Opens the pages in Firefox and clicks through them. Needed for modern applications.",
  },
  {
    section: "ajaxSpider",
    step: "AJAX_SPIDER",
    title: "AJAX spider",
    text: "Clicks through the pages in another way, with Crawljax. Slower: turn it on when the client spider misses pages.",
  },
] as const

export function DiscoveryStep({ options }: { options: ScanOptions }) {
  return (
    <div className="flex flex-col gap-5">
      <PresetChoice />
      <PresetNotice options={options} />
      {SPIDERS.map((spider) => (
        <SpiderCard key={spider.section} {...spider} options={options} />
      ))}
      <ApiCard options={options} />
    </div>
  )
}

function SpiderCard({
  section,
  step,
  title,
  text,
  options,
}: (typeof SPIDERS)[number] & { options: ScanOptions }) {
  const { control } = useFormContext<ScanValues>()
  const choices = useScanChoices()
  const custom = choices.preset === "CUSTOM"
  const settings = chosenSettings(choices, options)
  const { enabled } = settings[section]
  const { icon: Icon } = STEPS[step]
  const missing = options.engines.some(
    ({ engine, available }) => engine === step && !available,
  )

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
          {title}
          {missing ? (
            <Badge
              variant="outline"
              className="border-orange-500/40 text-orange-700 dark:text-orange-400"
            >
              Missing in ZAP
            </Badge>
          ) : null}
        </CardTitle>
        <CardDescription>{text}</CardDescription>
        <CardAction>
          {custom ? (
            <Controller
              control={control}
              name={`settings.${section}.enabled`}
              render={({ field: { value, onChange, ...field } }) => (
                <Switch
                  {...field}
                  aria-label={title}
                  checked={value}
                  onCheckedChange={onChange}
                />
              )}
            />
          ) : (
            <Badge variant={enabled ? "secondary" : "outline"}>
              {enabled ? "On" : "Off"}
            </Badge>
          )}
        </CardAction>
      </CardHeader>
      {enabled ? (
        <CardContent>
          {custom ? (
            <SettingFields section={section} limits={options.limits} />
          ) : (
            <SettingList section={section} settings={settings} />
          )}
        </CardContent>
      ) : null}
      {section === "traditionalSpider" && custom ? <NoSpider /> : null}
    </Card>
  )
}

/** Where the form says that every spider is off. */
function NoSpider() {
  const { getFieldState, formState } = useFormContext<ScanValues>()
  const { error } = getFieldState("settings.traditionalSpider.enabled", formState)
  if (!error) return null
  return (
    <CardContent>
      <FieldError>{error.message}</FieldError>
    </CardContent>
  )
}
