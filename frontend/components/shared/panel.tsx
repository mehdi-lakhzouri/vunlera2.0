import Link from "next/link"
import { ArrowRight, type LucideIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

/** One subject of a page, with a way to the page that says more. */
export function Panel({
  title,
  icon: Icon,
  description,
  link,
  badge,
  className,
  children,
}: {
  title: string
  icon?: LucideIcon
  description: string
  link?: { href: string; label: string }
  /** In place of the link. */
  badge?: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          {Icon ? (
            <Icon aria-hidden className="size-4 text-muted-foreground" />
          ) : null}
          {title}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
        {link ? (
          <CardAction>
            <Button variant="outline" size="sm" asChild>
              <Link href={link.href} aria-label={`${title}: ${link.label}`}>
                {link.label} <ArrowRight className="size-3" />
              </Link>
            </Button>
          </CardAction>
        ) : badge ? (
          <CardAction>
            <Badge variant="outline">{badge}</Badge>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}
