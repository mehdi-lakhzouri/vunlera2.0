import { CheckCircle2, CircleDashed } from "lucide-react"

import { CAPABILITIES } from "@/components/zap/zap-meta"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import type { ZapCapability } from "@/lib/api/models"
import { cn } from "@/lib/utils"

/** What this ZAP can do. Only an administrator learns which add-ons are missing. */
export function CapabilityList({
  capabilities,
}: {
  capabilities: (Pick<ZapCapability, "name" | "available"> &
    Partial<Pick<ZapCapability, "missingAddOns">>)[]
}) {
  return (
    <ItemGroup className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {capabilities.map(({ name, available, missingAddOns }) => {
        const { label, icon: Icon, description } = CAPABILITIES[name]
        return (
          <Item
            key={name}
            role="listitem"
            variant="outline"
            className={cn("flex-nowrap items-start", !available && "border-dashed")}
          >
            <ItemMedia variant="icon">
              <span
                className={cn(
                  "flex size-9 items-center justify-center rounded-xl",
                  available
                    ? "bg-primary/10 text-primary"
                    : "bg-muted text-muted-foreground",
                )}
              >
                <Icon aria-hidden="true" />
              </span>
            </ItemMedia>
            <ItemContent className="min-w-0">
              <ItemTitle>{label}</ItemTitle>
              <ItemDescription className="line-clamp-none text-xs">
                {!available && missingAddOns?.length ? (
                  <>
                    Install{" "}
                    <code className="font-mono text-foreground">
                      {missingAddOns.join(", ")}
                    </code>{" "}
                    in ZAP to use it.
                  </>
                ) : (
                  description
                )}
              </ItemDescription>
            </ItemContent>
            <ItemActions>
              {available ? (
                <CheckCircle2
                  role="img"
                  aria-label="Available"
                  className="size-4 text-green-600 dark:text-green-500"
                />
              ) : (
                <CircleDashed
                  role="img"
                  aria-label="Unavailable"
                  className="size-4 text-muted-foreground"
                />
              )}
            </ItemActions>
          </Item>
        )
      })}
    </ItemGroup>
  )
}
