import { ArrowRight, Lock, TriangleAlert } from "lucide-react"

import { SettingList } from "@/components/scans/setting-field"
import { STEPS } from "@/components/scans/scan-meta"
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
import type { ScanConfiguration, ScanSettings } from "@/lib/api/models"
import type { SettingChange } from "@/lib/scan-settings"
import { readAddress } from "@/lib/target-scope"
import { humanize } from "@/lib/utils"

/* The parts of an effective configuration: the review of the wizard and the page of
   a scan show the same ones. */

type Settings =
  | Pick<ScanSettings, "traditionalSpider" | "clientSpider">
  | Pick<ScanConfiguration, "traditionalSpider" | "clientSpider">

export function ExplorationPanel({ settings }: { settings: Settings }) {
  const spiders = [
    ["TRADITIONAL_SPIDER", "traditionalSpider", settings.traditionalSpider],
    ["CLIENT_SPIDER", "clientSpider", settings.clientSpider],
  ] as const
  return (
    <Panel title="Exploration" description="How ZAP looks for the pages.">
      <div className="flex flex-col gap-5">
        {spiders.map(([step, section, spider]) => {
          const { icon: Icon } = STEPS[step]
          return (
            <section key={step} className="flex flex-col gap-3">
              <h3 className="flex items-center gap-2 text-sm font-medium">
                <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
                {step === "CLIENT_SPIDER" ? "Client spider" : "Traditional spider"}
                <Badge variant={spider?.enabled ? "secondary" : "outline"}>
                  {spider?.enabled ? "On" : "Off"}
                </Badge>
              </h3>
              {spider?.enabled ? (
                <SettingList section={section} settings={settings} />
              ) : null}
            </section>
          )
        })}
      </div>
    </Panel>
  )
}

export function AnalysisPanel({
  passiveScan,
}: {
  passiveScan: ScanSettings["passiveScan"] | null
}) {
  if (!passiveScan) {
    return (
      <Panel title="Analysis" description="This scan only looks for the pages.">
        <p className="text-sm text-muted-foreground">
          A discovery reports no alert. A baseline scan does both.
        </p>
      </Panel>
    )
  }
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
          <ul className="flex flex-wrap gap-1.5">
            {rules.map(({ pluginId, alertThreshold }) => (
              <li key={pluginId}>
                <Badge variant="outline">
                  <span className="font-mono">{pluginId}</span>
                  {humanize(alertThreshold)}
                </Badge>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Panel>
  )
}

export const ScopePanel = ({ scope }: { scope: ScanConfiguration["scope"] }) => (
  <Panel
    title="Scope"
    description="ZAP refuses every request outside these rules."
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
    title: "Nothing outside the scope",
    text: "ZAP blocks the request before it leaves, for the browser as well.",
  },
  {
    title: "No form sent by the traditional spider",
    text: "It reads the forms and never submits them.",
  },
  {
    title: "Logout links are avoided",
    text: "ZAP stays away from the links that look like a sign-out.",
  },
  {
    title: "No attack",
    text: "Discovery and baseline scans only visit pages and read their answers.",
  },
] as const

/** Applied to every scan. Nobody can turn them off, here or through the API. */
export function SafeguardsPanel({ withBrowser }: { withBrowser: boolean }) {
  return (
    <Panel
      title="Always on"
      icon={Lock}
      description="Safeguards of the platform. No setting changes them."
    >
      <ItemGroup className="gap-2">
        {SAFEGUARDS.map(({ title, text }) => (
          <Item key={title} size="xs" variant="muted" role="listitem">
            <ItemMedia variant="icon">
              <Lock className="text-muted-foreground" />
            </ItemMedia>
            <ItemContent>
              <ItemTitle>{title}</ItemTitle>
              <ItemDescription className="text-xs">{text}</ItemDescription>
            </ItemContent>
          </Item>
        ))}
        {withBrowser ? (
          <Item
            size="xs"
            variant="outline"
            role="listitem"
            className="border-dashed border-yellow-600/50"
          >
            <ItemMedia variant="icon">
              <TriangleAlert className="text-yellow-600 dark:text-yellow-500" />
            </ItemMedia>
            <ItemContent>
              <ItemTitle>The browser may still send a form</ItemTitle>
              <ItemDescription className="text-xs">
                ZAP cannot prevent it in the client spider. Leave out the paths that
                create orders, messages or accounts.
              </ItemDescription>
            </ItemContent>
          </Item>
        ) : null}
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
