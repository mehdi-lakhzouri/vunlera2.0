"use client"

import { FileText, Puzzle, Route } from "lucide-react"

import { DetailIcon, DetailSheet } from "@/components/shared/detail-sheet"
import {
  CapabilityBadges,
  CapabilityHow,
  CapabilityMissing,
  CapabilityNeeds,
  CapabilityPlace,
  CapabilityRelated,
  CapabilityUse,
} from "@/components/zap/capabilities/capability-details"
import { capabilityHref } from "@/components/zap/capabilities/capability-meta"
import type { Capability } from "@/components/zap/capabilities/use-capabilities"
import {
  DocumentationButton,
  FullPageButton,
} from "@/components/zap/rules/rule-details"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

export function CapabilitySheet({
  capability,
  capabilities,
  open,
  onOpenChange,
  onCloseAutoFocus,
}: {
  capability: Capability
  capabilities: Capability[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onCloseAutoFocus: (event: Event) => void
}) {
  const { name, label, icon: Icon, description, documentationUrl } = capability
  return (
    <DetailSheet
      open={open}
      onOpenChange={onOpenChange}
      onCloseAutoFocus={onCloseAutoFocus}
      media={
        <DetailIcon>
          <Icon aria-hidden="true" />
        </DetailIcon>
      }
      title={label}
      description={description}
      badges={<CapabilityBadges capability={capability} />}
      footer={
        <>
          <FullPageButton href={capabilityHref(name)} />
          <div className="ml-auto">
            <DocumentationButton href={documentationUrl} />
          </div>
        </>
      }
    >
      <CapabilityMissing capability={capability} />
      <Tabs defaultValue="overview" className="gap-4">
        <TabsList className="w-full" aria-label="Capability details">
          <TabsTrigger value="overview">
            <FileText className="hidden sm:block" /> Overview
          </TabsTrigger>
          <TabsTrigger value="needs">
            <Puzzle className="hidden sm:block" /> Requirements
          </TabsTrigger>
          <TabsTrigger value="test">
            <Route className="hidden sm:block" /> In a test
          </TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="space-y-4">
          <CapabilityHow capability={capability} />
          <CapabilityUse capability={capability} />
        </TabsContent>
        <TabsContent value="needs">
          <CapabilityNeeds capability={capability} />
        </TabsContent>
        <TabsContent value="test" className="space-y-4">
          <CapabilityPlace capability={capability} capabilities={capabilities} />
          <CapabilityRelated name={name} />
        </TabsContent>
      </Tabs>
    </DetailSheet>
  )
}
