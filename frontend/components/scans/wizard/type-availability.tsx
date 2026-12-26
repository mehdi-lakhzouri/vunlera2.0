"use client"

import Link from "next/link"

import {
  blockedTypes,
  SCAN_BLOCKERS,
  type BlockedTypes,
  type BlockerFix,
} from "@/components/scans/scan-blockers"
import { TYPES } from "@/components/scans/scan-meta"
import { SyncButton, useCatalogSync } from "@/components/zap/catalog"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { ScanBlocker, ScanOptions } from "@/lib/api/models"
import { useSyncZapPolicies } from "@/lib/api/zap-policies"
import { useSyncZapRules } from "@/lib/api/zap-rules"
import { useSession } from "@/lib/auth/session"

/** Next to a type that cannot run. */
export function BlockerBadge({ code }: { code: ScanBlocker }) {
  const { badge, icon: Icon, title, text } = SCAN_BLOCKERS[code]
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge
          variant="outline"
          tabIndex={0}
          className="border-orange-500/40 text-orange-700 dark:text-orange-400"
        >
          <Icon aria-hidden="true" />
          {badge}
        </Badge>
      </TooltipTrigger>
      <TooltipContent className="max-w-64 text-pretty">
        {title}. {text}
      </TooltipContent>
    </Tooltip>
  )
}

/** Why some types cannot run, and what to do. Nothing when they all can. */
export const TypeAvailability = ({ options }: { options: ScanOptions }) =>
  blockedTypes(options).map((blocked) => <Blocked key={blocked.code} {...blocked} />)

function Blocked({ code, types, missingAddOns }: BlockedTypes) {
  const canManage = useSession().can("zap:manage")
  const { icon: Icon, title, text, fix } = SCAN_BLOCKERS[code]
  const names = new Intl.ListFormat("en").format(types.map((type) => TYPES[type].label))
  return (
    <Alert className="border-orange-500/40 bg-orange-500/5">
      <Icon />
      <AlertTitle>
        {names} cannot run: {title}
      </AlertTitle>
      <AlertDescription className="flex flex-col items-start gap-3">
        <span>
          {text}
          {missingAddOns.length > 0 ? ` Missing: ${missingAddOns.join(", ")}.` : null}
          {canManage ? null : " Ask an administrator to take care of it."}
        </span>
        {canManage ? <Fix fix={fix} /> : null}
      </AlertDescription>
    </Alert>
  )
}

function Fix({ fix }: { fix: BlockerFix }) {
  if ("href" in fix) {
    return (
      <Button size="sm" variant="outline" className="no-underline!" asChild>
        <Link href={fix.href}>{fix.label}</Link>
      </Button>
    )
  }
  return fix.sync === "rules" ? <SyncRules /> : <SyncPolicies />
}

/* They read ZAP. What can run is then asked again: see `scanReadiness`. */
const SyncRules = () => (
  <SyncButton {...useCatalogSync(useSyncZapRules())} what="the rules" />
)
const SyncPolicies = () => (
  <SyncButton {...useCatalogSync(useSyncZapPolicies())} what="the policies" />
)
