import {
  FileQuestion,
  ListX,
  PlugZap,
  PowerOff,
  Puzzle,
  RefreshCw,
  type LucideIcon,
} from "lucide-react"

import type { ScanBlocker, ScanOptions, ScanType } from "@/lib/api/models"
import { tabHref, ZAP_PAGE } from "@/lib/navigation"

/** What an administrator does about it: here, or on another page. */
export type BlockerFix =
  { sync: "rules" | "policies" } | { label: string; href: string }

interface BlockerMeaning {
  badge: string
  icon: LucideIcon
  /** Completes "Active and Full: …". */
  title: string
  text: string
  fix: BlockerFix
}

const OPEN_ZAP = { label: "Open ZAP", href: ZAP_PAGE.href }
const SEE_POLICIES = { label: "See the policies", href: tabHref(ZAP_PAGE, "policies") }

/* The API decides what is blocked, and by what. Here are only the words for it. */
export const SCAN_BLOCKERS: Record<ScanBlocker, BlockerMeaning> = {
  ZAP_NOT_CONFIGURED: {
    badge: "ZAP not set up",
    icon: PlugZap,
    title: "ZAP is not set up",
    text: "Vunlera needs the address of a ZAP to scan. A draft can be saved meanwhile.",
    fix: { label: "Set up ZAP", href: ZAP_PAGE.href },
  },
  ZAP_DISABLED: {
    badge: "ZAP turned off",
    icon: PowerOff,
    title: "ZAP is turned off in Vunlera",
    text: "Nothing can run until it is turned on again. A draft can be saved meanwhile.",
    fix: OPEN_ZAP,
  },
  ZAP_NOT_CONNECTED: {
    badge: "ZAP not connected",
    icon: PlugZap,
    title: "ZAP is not connected",
    text: "It did not pass its last check. A draft can be saved meanwhile.",
    fix: { label: "Check the connection", href: ZAP_PAGE.href },
  },
  ADD_ONS_MISSING: {
    badge: "Add-on missing",
    icon: Puzzle,
    title: "ZAP lacks an add-on",
    text: "Install what is missing in ZAP, then check its connection again.",
    fix: { label: "See the capabilities", href: tabHref(ZAP_PAGE, "capabilities") },
  },
  RULES_NOT_SYNCHRONIZED: {
    badge: "Rules not read",
    icon: RefreshCw,
    title: "The rules of ZAP were never read",
    text: "An attack uses a policy, and a policy is made of rules. Synchronize the rules, then the policies.",
    fix: { sync: "rules" },
  },
  POLICIES_NOT_SYNCHRONIZED: {
    badge: "Policies not read",
    icon: RefreshCw,
    title: "The policies of ZAP were never read",
    text: "An attack needs one of them. Synchronize them to choose one.",
    fix: { sync: "policies" },
  },
  POLICIES_STALE: {
    badge: "Policies out of date",
    icon: RefreshCw,
    title: "The policies are out of date",
    text: "ZAP changed since they were read. Synchronize them, so that no attack runs with rules that nobody has seen.",
    fix: { sync: "policies" },
  },
  POLICIES_INCOMPATIBLE: {
    badge: "No usable policy",
    icon: ListX,
    title: "ZAP cannot run any of its policies",
    text: "Each one turns on rules that ZAP lacks. The page of a policy lists them.",
    fix: SEE_POLICIES,
  },
  NO_POLICY: {
    badge: "No policy",
    icon: FileQuestion,
    title: "ZAP has no policy to attack with",
    text: "Add one in ZAP, then synchronize the policies.",
    fix: SEE_POLICIES,
  },
}

export interface BlockedTypes {
  code: ScanBlocker
  types: ScanType[]
  /** Empty for who does not administer ZAP. */
  missingAddOns: string[]
}

/** The types by what blocks them: one explanation for those that share it. */
export function blockedTypes({ types }: ScanOptions): BlockedTypes[] {
  const byCode = new Map<ScanBlocker, BlockedTypes>()
  for (const { type, blocker } of types) {
    if (!blocker) continue
    const { code, missingAddOns } = blocker
    const known = byCode.get(code)
    byCode.set(code, {
      code,
      types: [...(known?.types ?? []), type],
      missingAddOns: [...new Set([...(known?.missingAddOns ?? []), ...missingAddOns])],
    })
  }
  return [...byCode.values()]
}
