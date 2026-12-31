"use client"

import * as React from "react"
import { useQueryClient } from "@tanstack/react-query"
import {
  CircleCheck,
  CircleDashed,
  Download,
  FlaskConical,
  RefreshCw,
  TriangleAlert,
} from "lucide-react"

import { AiLoadError } from "@/components/ai/ai-load-error"
import { useConfirm } from "@/components/shared/confirm-dialog"
import { Panel } from "@/components/shared/panel"
import { AddOnsTable } from "@/components/zap/add-ons-table"
import { SectionHeader } from "@/components/zap/catalog"
import { CAPABILITIES } from "@/components/zap/capabilities/capability-meta"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import type { ZapAddOnsChange, ZapManagedAddOn } from "@/lib/api/models"
import {
  onZap,
  useInstallZapAddOns,
  useRefreshZapAddOns,
  useZapAddOns,
  useZapSettings,
} from "@/lib/api/zap"
import { cn, formatRelativeTime, humanize } from "@/lib/utils"

/** Only for administrators. */
export function AddOnsPanel() {
  const { data, error, refetch } = useZapAddOns()
  return (
    <>
      <SectionHeader
        title="Add-ons"
        description="What gives ZAP its capabilities. ZAP downloads them itself."
      >
        <ReadAgain />
      </SectionHeader>
      {data ? (
        <>
          <Managed {...data} />
          <SectionHeader title="Everything in this ZAP" description="As it last said." />
          <AddOnsTable addOns={data.addOns} />
        </>
      ) : error ? (
        <AiLoadError error={error} onRetry={() => void refetch()} />
      ) : (
        <Skeleton className="h-64 rounded-3xl" aria-busy="true" />
      )}
    </>
  )
}

const isMissing = ({ installedVersion }: ZapManagedAddOn) => installedVersion === null

/** What Vunlera uses, and what it can ask ZAP to install or update. */
function Managed({
  managed,
  updatesKnown,
  change,
}: {
  managed: ZapManagedAddOn[]
  updatesKnown: boolean
  change: ZapAddOnsChange | null
}) {
  const { data: settings } = useZapSettings()
  const install = useInstallZapAddOns()
  const [dialog, confirm] = useConfirm()
  useRefreshAtTheEnd(change)

  if (managed.length === 0) return null
  const running = change?.status === "RUNNING"
  const busy = running || install.isPending || !settings?.enabled
  // The rules that are not proven yet are never part of a group: each one is a choice.
  const wanted = managed.filter(
    (addOn) => addOn.availableVersion && !addOn.experimentalRules,
  )
  const ask = (addOns: ZapManagedAddOn[]) => {
    const names = addOns.map(({ name }) => name).join(", ")
    const experimental = addOns.some(({ experimentalRules }) => experimentalRules)
    confirm({
      icon: experimental ? FlaskConical : Download,
      title:
        addOns.length === 1
          ? `${isMissing(addOns[0]) ? "Install" : "Update"} ${names}?`
          : `Install or update ${addOns.length} add-ons?`,
      description: [
        addOns.length > 1 ? `${names}.` : null,
        "ZAP downloads what it needs from its marketplace. No scan can run until it is done, and the rules and policies are then read again.",
        experimental
          ? "These rules are still being tested: try them in a laboratory first. They only run in a scan that chooses them."
          : null,
      ]
        .filter(Boolean)
        .join(" "),
      confirmLabel: addOns.length === 1 && !isMissing(addOns[0]) ? "Update" : "Install",
      onConfirm: () => install.mutate(addOns.map(({ id }) => id)),
    })
  }

  return (
    <Panel
      title="What Vunlera uses"
      description={
        updatesKnown
          ? "With what ZAP can install or update."
          : "ZAP could not read its marketplace: it needs the internet. Read again in a moment."
      }
    >
      <div className="flex flex-col gap-4">
        {change ? <LastChange change={change} /> : null}
        {wanted.length > 1 ? (
          <Button
            size="sm"
            className="self-start"
            disabled={busy}
            onClick={() => ask(wanted)}
          >
            <Download data-icon="inline-start" /> Install or update all {wanted.length}
          </Button>
        ) : null}
        <ItemGroup className="grid gap-2 lg:grid-cols-2">
          {managed.map((addOn) => (
            <AddOnItem
              key={addOn.id}
              addOn={addOn}
              busy={busy}
              installing={running && change.addOns.includes(addOn.id)}
              onInstall={() => ask([addOn])}
            />
          ))}
        </ItemGroup>
      </div>
      {dialog}
    </Panel>
  )
}

/** The capabilities, the rules and the policies all follow from the add-ons. */
function useRefreshAtTheEnd(change: ZapAddOnsChange | null) {
  const client = useQueryClient()
  const status = change?.status
  const before = React.useRef(status)
  React.useEffect(() => {
    if (before.current === "RUNNING" && status !== "RUNNING") {
      for (const queryKey of onZap.invalidates) {
        void client.invalidateQueries({ queryKey })
      }
    }
    before.current = status
  }, [client, status])
}

function LastChange({ change }: { change: ZapAddOnsChange }) {
  const { status, addOns, message, endedAt } = change
  if (status === "RUNNING") {
    return (
      <Alert role="status">
        <Spinner />
        <AlertTitle>ZAP installs {addOns.join(", ")}</AlertTitle>
        <AlertDescription>
          It can take a few minutes. You can leave this page.
        </AlertDescription>
      </Alert>
    )
  }
  // A success needs no words: the versions below tell it.
  if (!message) return null
  return (
    <Alert className="border-orange-500/40">
      <TriangleAlert />
      <AlertTitle>
        The last installation{status === "FAILED" ? " failed" : " needs your attention"}
        {endedAt ? `, ${formatRelativeTime(endedAt)}` : null}
      </AlertTitle>
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  )
}

const OTHER_USES: Record<string, string> = {
  oast: "Tells when the application calls a server on its own",
}

const usedFor = ({ id, capabilities, experimentalRules }: ZapManagedAddOn) =>
  experimentalRules
    ? "More rules, that a scan has to choose"
    : (OTHER_USES[id] ??
      capabilities.map((capability) => CAPABILITIES[capability].label).join(", "))

function AddOnItem({
  addOn,
  busy,
  installing,
  onInstall,
}: {
  addOn: ZapManagedAddOn
  busy: boolean
  installing: boolean
  onInstall: () => void
}) {
  const { name, status, installedVersion, availableVersion } = addOn
  const missing = isMissing(addOn)
  const Icon = missing ? CircleDashed : CircleCheck
  return (
    <Item variant="outline" size="sm" className="flex-nowrap items-start">
      <ItemMedia>
        <Icon
          aria-hidden
          className={cn(
            "size-4",
            missing ? "text-muted-foreground" : "text-green-600 dark:text-green-500",
          )}
        />
      </ItemMedia>
      <ItemContent className="min-w-0">
        <ItemTitle className="flex-wrap">
          {name}
          {status && status !== "release" ? (
            <Badge variant="outline">{humanize(status)}</Badge>
          ) : null}
        </ItemTitle>
        <ItemDescription>{usedFor(addOn)}</ItemDescription>
        <p className="text-xs text-muted-foreground">
          {missing ? "Not installed" : `Version ${installedVersion}`}
          {availableVersion ? ` · ${availableVersion} available` : null}
        </p>
      </ItemContent>
      {availableVersion ? (
        <ItemActions>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            aria-busy={installing}
            aria-label={`${missing ? "Install" : "Update"} ${name}`}
            onClick={onInstall}
          >
            {installing ? <Spinner data-icon="inline-start" /> : null}
            {missing ? "Install" : "Update"}
          </Button>
        </ItemActions>
      ) : null}
    </Item>
  )
}

/** How old the answer of ZAP is. The capabilities come from its add-ons. */
export function ReadAgain() {
  const { data: addOns } = useZapAddOns()
  const { data: settings } = useZapSettings()
  const refresh = useRefreshZapAddOns()
  if (!addOns?.retrievedAt) return null
  return (
    <>
      <span className="text-xs text-muted-foreground">
        {addOns.stale ? "Last known, read " : "Read "}
        {formatRelativeTime(addOns.retrievedAt)}
      </span>
      <Button
        variant="outline"
        size="sm"
        disabled={!settings?.enabled || refresh.isPending}
        aria-busy={refresh.isPending}
        onClick={() => refresh.mutate()}
      >
        <RefreshCw
          data-icon="inline-start"
          className={cn(refresh.isPending && "animate-spin")}
        />
        Read again
      </Button>
    </>
  )
}
