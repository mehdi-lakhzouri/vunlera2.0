import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { cn, initials } from "@/lib/utils"

/** The API has no pictures: initials. */
export function UserAvatar({
  name,
  tone = "solid",
  className,
}: {
  name: string
  tone?: "solid" | "soft"
  className?: string
}) {
  return (
    <Avatar className={cn("size-8 shrink-0 rounded-lg after:rounded-lg", className)}>
      <AvatarFallback
        className={cn(
          "rounded-[inherit] text-xs font-bold",
          tone === "solid"
            ? "bg-primary text-primary-foreground"
            : "bg-primary/10 text-primary",
        )}
      >
        {initials(name)}
      </AvatarFallback>
    </Avatar>
  )
}
