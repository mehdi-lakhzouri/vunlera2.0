import { toast } from "sonner"

import { useSyncZapRules } from "@/lib/api/zap-rules"

/** Runs a synchronization and says what it changed. */
export function useRulesSync() {
  const { mutate, isPending } = useSyncZapRules()

  const sync = () =>
    mutate(undefined, {
      onSuccess: ({ status, message, added, modified, unavailable }) => {
        if (status === "FAILED") {
          toast.error("The catalog was not synchronized.", {
            description: message ?? undefined,
          })
          return
        }
        const changes = [
          [added, "added"],
          [modified, "changed"],
          [unavailable, "no longer available"],
        ] as const
        toast.success("Catalog synchronized.", {
          description:
            changes
              .filter(([count]) => count)
              .map(([count, what]) => `${count} ${what}`)
              .join(", ") || "Nothing changed.",
        })
      },
    })

  return { sync, isSyncing: isPending }
}
