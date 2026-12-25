import Link from "next/link"

import { UserAvatar } from "@/components/shared/user-avatar"
import { cn, formatDate, formatDateTime } from "@/lib/utils"

/** The name of a row: it opens the details, for the keyboard as well. */
export function RowTitle({
  title,
  subtitle,
  media,
  href,
  onOpen,
  mono,
  wide,
}: {
  title: string
  subtitle?: React.ReactNode
  media?: React.ReactNode
  /** Either a page or a panel. Neither: the row cannot be opened. */
  href?: string
  onOpen?: () => void
  mono?: boolean
  /** For long names. */
  wide?: boolean
}) {
  const className =
    "block max-w-full truncate rounded-sm text-left text-sm font-medium outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/30"
  return (
    <div className={cn("flex items-center gap-3", wide ? "max-w-96" : "max-w-72")}>
      {media}
      <div className="min-w-0">
        {href ? (
          <Link href={href} className={className}>
            {title}
          </Link>
        ) : onOpen ? (
          <button type="button" onClick={onOpen} className={className}>
            {title}
          </button>
        ) : (
          <span className="block truncate text-sm font-medium">{title}</span>
        )}
        {subtitle ? (
          <p
            className={cn(
              "truncate text-xs text-muted-foreground",
              mono && "font-mono",
            )}
          >
            {subtitle}
          </p>
        ) : null}
      </div>
    </div>
  )
}

export const UserTitle = ({
  user,
  onOpen,
}: {
  user: { name: string; email: string }
  onOpen: () => void
}) => (
  <RowTitle
    title={user.name}
    subtitle={user.email}
    media={<UserAvatar name={user.name} tone="soft" />}
    onOpen={onOpen}
  />
)

/** A date, with its time on hover. */
export function DateCell({ value, none = "—" }: { value: string | null; none?: string }) {
  if (!value) return <span className="text-xs text-muted-foreground">{none}</span>
  return (
    <time
      dateTime={value}
      title={formatDateTime(value)}
      className="text-xs text-muted-foreground"
    >
      {formatDate(value)}
    </time>
  )
}
