import type {
  ActiveScanPolicyVersionStatus,
  TargetEnvironment,
} from "@/lib/scanning/types";

export const STATUS_CLASS: Record<"ACTIVE" | "ARCHIVED", string> = {
  ACTIVE:
    "border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-300",
  ARCHIVED: "border-muted-foreground/20 bg-muted text-muted-foreground",
};

export const VERSION_STATUS_CLASS: Record<
  ActiveScanPolicyVersionStatus,
  string
> = {
  DRAFT: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  PUBLISHED:
    "border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-300",
  ARCHIVED: "border-muted-foreground/20 bg-muted text-muted-foreground",
};

export const ENVIRONMENT_CLASS: Record<TargetEnvironment, string> = {
  LOCAL: "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300",
  LAB: "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300",
  DEV: "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300",
  STAGING:
    "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  PREPROD:
    "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  PROD: "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300",
};

export function formatGuardrailDate(value: string | null): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}
