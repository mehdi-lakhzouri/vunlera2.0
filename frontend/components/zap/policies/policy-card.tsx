import { FileText } from "lucide-react"

import { ZapPolicyStatusBadge } from "@/components/shared/badges"
import {
  PolicyIcon,
  PolicySource,
  RuleCoverage,
} from "@/components/zap/policies/policy-meta"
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
import type { ZapPolicyItem } from "@/lib/api/models"
import { cn } from "@/lib/utils"

export function PolicyCard({
  policy,
  onOpen,
}: {
  policy: ZapPolicyItem
  onOpen: () => void
}) {
  const { name, description, status } = policy
  return (
    <Card
      className={cn(
        "h-full transition-all hover:-translate-y-0.5 hover:shadow-lg hover:shadow-foreground/5",
        status === "UNAVAILABLE" && "bg-muted/40"
      )}
    >
      <CardHeader>
        <PolicyIcon className="mb-2 size-10 rounded-2xl" />
        <CardAction>
          <ZapPolicyStatusBadge value={status} />
        </CardAction>
        <CardTitle className="truncate text-base" title={name}>
          {name}
        </CardTitle>
        <CardDescription className="line-clamp-3">
          {description ?? "ZAP publishes no description of this policy."}
        </CardDescription>
      </CardHeader>
      <CardContent className="mt-auto space-y-4 text-sm">
        <RuleCoverage policy={policy} />
        <PolicySource policy={policy} />
      </CardContent>
      <CardFooter>
        <Button
          size="sm"
          variant="outline"
          className="flex-1"
          aria-label={`View details of ${name}`}
          onClick={onOpen}
        >
          <FileText className="size-4" /> View details
        </Button>
      </CardFooter>
    </Card>
  )
}
