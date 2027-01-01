import { ArrowRight, Lock, TriangleAlert } from "lucide-react"

import { OwnRules } from "@/components/scans/own-rules"
import { SettingList } from "@/components/scans/setting-field"
import { API_FORMATS, STEPS } from "@/components/scans/scan-meta"
import { Panel } from "@/components/shared/panel"
import { ScopeMap } from "@/components/targets/scope-map"
import { Badge } from "@/components/ui/badge"
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import type { Scan, ScanConfiguration, ScanSettings } from "@/lib/api/models"
import { SECTION_LABELS, type SettingChange } from "@/lib/scan-settings"
import { readAddress } from "@/lib/target-scope"
import { humanize } from "@/lib/utils"

/* The parts of an effective configuration: the review of the wizard and the page of
   a scan show the same ones. */

type Exploration = Pick<
  ScanConfiguration,
  "traditionalSpider" | "clientSpider" | "ajaxSpider"
>
/** A draft does not tell the name of its file. */
type Api = NonNullable<Scan["apiImport"]> | NonNullable<ScanConfiguration["apiImport"]>

export function ExplorationPanel({
  settings,
  api,
}: {
  settings: Exploration
  api: Api | null
}) {
  const spiders = [
    ["TRADITIONAL_SPIDER", "traditionalSpider", settings.traditionalSpider],
    ["CLIENT_SPIDER", "clientSpider", settings.clientSpider],
    ["AJAX_SPIDER", "ajaxSpider", settings.ajaxSpider],
  ] as const
  return (
    <Panel title="Exploration" description="How ZAP looks for the pages.">
      <div className="flex flex-col gap-5">
        {spiders.map(([step, section, spider]) => {
          // Null: this type of scan has none.
          if (!spider) return null
          const { icon: Icon } = STEPS[step]
          return (
            <section key={step} className="flex flex-col gap-3">
              <h3 className="flex items-center gap-2 text-sm font-medium">
                <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
                {SECTION_LABELS[section]}
                <Badge variant={spider.enabled ? "secondary" : "outline"}>
                  {spider.enabled ? "On" : "Off"}
                </Badge>
              </h3>
              {spider.enabled ? (
                <SettingList section={section} settings={settings} />
              ) : null}
            </section>
          )
        })}
        {api ? <ApiSection api={api} /> : null}
      </div>
    </Panel>
  )
}

function ApiSection({ api }: { api: Api }) {
  const { format, address, allowWrites } = api
  const { icon: Icon } = STEPS.API_IMPORT
  return (
    <section className="flex flex-col gap-3">
      <h3 className="flex items-center gap-2 text-sm font-medium">
        <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
        API description
        <Badge variant="secondary">{API_FORMATS[format].label}</Badge>
      </h3>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-3">
        <div className="min-w-0 sm:col-span-2">
          <dt className="text-xs text-muted-foreground">{address ? "Address" : "File"}</dt>
          <dd className="mt-0.5 text-sm font-medium break-all">
            {address ?? ("file" in api ? api.file?.name : "Chosen")}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Calls that change data</dt>
          <dd className="mt-0.5 text-sm font-medium">{allowWrites ? "Yes" : "No"}</dd>
        </div>
      </dl>
    </section>
  )
}

export function AnalysisPanel({
  passiveScan,
}: {
  passiveScan: ScanSettings["passiveScan"]
}) {
  const { alertThreshold, rules } = passiveScan
  return (
    <Panel title="Analysis" description="How ZAP reads the answers it received.">
      <div className="flex flex-col gap-4">
        <SettingList section="passiveScan" settings={{ passiveScan }} />
        <p className="text-sm">
          Sensitivity:{" "}
          <strong className="font-medium">{humanize(alertThreshold)}</strong>
          <span className="text-muted-foreground">
            {rules.length > 0
              ? `, except for ${rules.length} ${rules.length === 1 ? "rule" : "rules"}`
              : ", for every passive rule"}
          </span>
        </p>
        {rules.length > 0 ? (
          <OwnRules
            type="PASSIVE"
            rules={rules.map(({ pluginId, alertThreshold }) => ({
              pluginId,
              levels: humanize(alertThreshold),
            }))}
          />
        ) : null}
      </div>
    </Panel>
  )
}

export const ScopePanel = ({ scope }: { scope: ScanConfiguration["scope"] }) => (
  <Panel
    title="Scope"
    description="The addresses that this scan may visit."
    badge={`Revision ${scope.revision}`}
  >
    <ScopeMap
      scope={scope}
      baseOrigin={readAddress(scope.baseUrl)?.origin ?? scope.baseUrl}
    />
  </Panel>
)

const SAFEGUARDS = [
  {
    title: "No form sent by the traditional spider",
    text: "It reads the forms and never submits them.",
  },
  {
    title: "Logout links are avoided",
    text: "ZAP stays away from the links that look like a sign-out.",
  },
] as const

const VISIT = [
  {
    title: "Nothing outside the scope",
    text: "ZAP blocks the request before it leaves, for the browser as well.",
  },
  ...SAFEGUARDS,
  {
    title: "No attack",
    text: "This scan only visits pages and reads their answers.",
  },
]

const ATTACK = [
  {
    title: "No other host",
    text: "ZAP explores and attacks the allowed addresses only.",
  },
  ...SAFEGUARDS,
]

const CAUTIONS = {
  browser: {
    title: "The browser may still send a form",
    text: "ZAP cannot prevent it in the spiders that use a browser. Leave out the paths that create orders, messages or accounts.",
  },
  attack: {
    title: "The attack sends forms, and may guess addresses",
    text: "Some rules, such as the search for hidden files, try addresses of their own on the allowed hosts, even on an excluded path. Turn them off when it matters.",
  },
  api: {
    title: "An API may redirect elsewhere",
    text: "ZAP follows the redirections of the operations that it calls. If one leaves the scope, the scan stops, but that request was sent.",
  },
  writes: {
    title: "The API may change data",
    text: "ZAP also calls the operations that create, change or delete, with values of its own.",
  },
  callbacks: {
    title: "The attack may make the application call a server",
    text: "Some rules look for a weakness that way. The server is ZAP itself, or a public one when an administrator chose it.",
  },
}

/** Applied to every scan. Nobody can turn them off, here or through the API. */
export function SafeguardsPanel({
  withBrowser,
  withAttack,
  api,
}: {
  withBrowser: boolean
  withAttack: boolean
  /** The one that the scan calls, if any. */
  api: { allowWrites: boolean } | null
}) {
  const cautions = [
    ...(withBrowser ? [CAUTIONS.browser] : []),
    ...(api ? [CAUTIONS.api] : []),
    ...(api?.allowWrites ? [CAUTIONS.writes] : []),
    ...(withAttack ? [CAUTIONS.attack, CAUTIONS.callbacks] : []),
  ]
  return (
    <Panel
      title="Always on"
      icon={Lock}
      description="Safeguards of the platform. No setting changes them."
    >
      <ItemGroup className="gap-2">
        {(withAttack ? ATTACK : VISIT).map(({ title, text }) => (
          <Item key={title} size="xs" variant="muted" role="listitem">
            <ItemMedia variant="icon">
              <Lock className="text-muted-foreground" />
            </ItemMedia>
            <ItemContent>
              <ItemTitle>{title}</ItemTitle>
              <ItemDescription className="line-clamp-none text-xs">
                {text}
              </ItemDescription>
            </ItemContent>
          </Item>
        ))}
        {cautions.map(({ title, text }) => (
          <Item
            key={title}
            size="xs"
            variant="outline"
            role="listitem"
            className="border-dashed border-yellow-600/50"
          >
            <ItemMedia variant="icon">
              <TriangleAlert className="text-yellow-600 dark:text-yellow-500" />
            </ItemMedia>
            <ItemContent>
              <ItemTitle>{title}</ItemTitle>
              <ItemDescription className="line-clamp-none text-xs">
                {text}
              </ItemDescription>
            </ItemContent>
          </Item>
        ))}
      </ItemGroup>
    </Panel>
  )
}

/** What a customization changes. Nothing to show for a preset as it is. */
export function ChangesPanel({ changes }: { changes: readonly SettingChange[] }) {
  return (
    <Panel
      title="Changed from Balanced"
      description={
        changes.length > 0
          ? "What this custom scan does differently."
          : "Nothing: this custom scan does the same as Balanced."
      }
      badge={changes.length > 0 ? String(changes.length) : undefined}
    >
      {changes.length > 0 ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Parameter</TableHead>
              <TableHead>Balanced</TableHead>
              <TableHead>This scan</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {changes.map(({ label, from, to }) => (
              <TableRow key={label}>
                <TableCell className="whitespace-normal">{label}</TableCell>
                <TableCell className="text-muted-foreground">{from}</TableCell>
                <TableCell className="font-medium">
                  <span className="flex items-center gap-1.5">
                    <ArrowRight
                      className="size-3.5 text-muted-foreground"
                      aria-hidden="true"
                    />
                    {to}
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}
    </Panel>
  )
}
