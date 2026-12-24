import { FileText } from "lucide-react"

import { ActionsMenu, type Action } from "@/components/shared/actions-menu"
import { ListCard } from "@/components/shared/list-card"
import { CapabilityBadges } from "@/components/zap/capabilities/capability-details"
import { stageOf, TRAFFIC } from "@/components/zap/capabilities/capability-meta"
import type { Capability } from "@/components/zap/capabilities/use-capabilities"
import { Button } from "@/components/ui/button"

export function CapabilityCard({
  capability,
  actions,
  onOpen,
}: {
  capability: Capability
  actions: Action[]
  onOpen: () => void
}) {
  const { name, label, description, available, icon, traffic, browser } = capability
  return (
    <ListCard
      icon={icon}
      muted={!available}
      title={label}
      subtitle={`Step ${stageOf(name).step} of a test`}
      menu={<ActionsMenu label={`Actions for ${label}`} actions={actions} />}
      badges={<CapabilityBadges capability={capability} />}
      note={`Sends: ${TRAFFIC[traffic].label.toLowerCase()}${browser ? " · Opens a browser" : ""}`}
      footer={
        <Button
          size="sm"
          className="w-full"
          aria-label={`View details of ${label}`}
          onClick={onOpen}
        >
          <FileText className="size-4" /> View details
        </Button>
      }
    >
      <p className="line-clamp-2 text-sm text-muted-foreground">{description}</p>
    </ListCard>
  )
}
