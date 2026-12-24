import { FileText } from "lucide-react"

import { MethodIcon, METHODS } from "@/components/auth-profiles/auth-meta"
import { ActionsMenu, type Action } from "@/components/shared/actions-menu"
import { AuthProfileStatusBadge } from "@/components/shared/badges"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import type { AuthProfile } from "@/lib/api/models"
import { formatDate } from "@/lib/utils"

export function ProfileCard({
  profile,
  actions,
  onOpen,
}: {
  profile: AuthProfile
  actions: Action[]
  /** Undefined for a deleted profile, which cannot be opened. */
  onOpen?: () => void
}) {
  const { name, method, role, testIdentity, status, verifiedAt } = profile
  return (
    <Card className="h-full transition-all hover:-translate-y-0.5 hover:shadow-lg hover:shadow-foreground/5">
      <CardHeader>
        <MethodIcon method={method} className="mb-2 size-10 rounded-2xl" />
        <CardAction>
          <AuthProfileStatusBadge value={status} />
        </CardAction>
        <CardTitle className="truncate text-base" title={name}>
          {name}
        </CardTitle>
        <CardDescription className="truncate">{testIdentity}</CardDescription>
      </CardHeader>
      <CardContent className="mt-auto space-y-2 text-sm">
        <div className="flex flex-wrap gap-2">
          <Badge variant="secondary">{METHODS[method].label}</Badge>
          <Badge variant="outline">{role}</Badge>
        </div>
        <p className="text-xs text-muted-foreground">
          {verifiedAt ? `Verified ${formatDate(verifiedAt)}` : "Never verified"}
          {profile.hasCredentials ? null : ", no credentials"}
        </p>
      </CardContent>
      <CardFooter className="gap-2">
        {onOpen ? (
          <Button
            size="sm"
            variant="outline"
            className="flex-1"
            aria-label={`View details of ${name}`}
            onClick={onOpen}
          >
            <FileText className="size-4" /> View details
          </Button>
        ) : null}
        <ActionsMenu label={`Actions for ${name}`} actions={actions} />
      </CardFooter>
    </Card>
  )
}
