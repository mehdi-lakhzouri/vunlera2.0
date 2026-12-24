"use client"

import * as React from "react"
import Link from "next/link"
import {
  Blocks,
  Bug,
  CircleCheck,
  CircleDashed,
  Compass,
  Eye,
  FileCode2,
  Workflow,
} from "lucide-react"

import { AiLoadError } from "@/components/ai/ai-load-error"
import { DataCards } from "@/components/data-table/data-cards"
import { DataTable, type Column } from "@/components/data-table/data-table"
import { FilterSelect } from "@/components/data-table/filter-select"
import { ListToolbar } from "@/components/data-table/list-toolbar"
import { useLocalPage } from "@/components/data-table/local-data-table"
import { useListState } from "@/components/data-table/use-list-state"
import { ViewToggle, type View } from "@/components/data-table/view-toggle"
import { ActionsMenu } from "@/components/shared/actions-menu"
import { AvailabilityBadge } from "@/components/shared/badges"
import { RowTitle } from "@/components/shared/cells"
import { EmptyState, NoMatch } from "@/components/shared/empty-state"
import { Kpi, KpiRow } from "@/components/shared/kpi"
import { Learn, type Lesson } from "@/components/shared/learn"
import { ReadAgain } from "@/components/zap/add-ons-panel"
import { CapabilityCard } from "@/components/zap/capabilities/capability-card"
import { CapabilityFlow } from "@/components/zap/capabilities/capability-flow"
import {
  capabilityHref,
  STAGES,
  stageOf,
  TRAFFIC,
  type Stage,
} from "@/components/zap/capabilities/capability-meta"
import { CapabilitySheet } from "@/components/zap/capabilities/capability-sheet"
import {
  useCapabilities,
  type Capability,
} from "@/components/zap/capabilities/use-capabilities"
import { SectionHeader } from "@/components/zap/catalog"
import { useCatalogActions } from "@/components/zap/use-catalog-actions"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { useAddressed, useKeepAddress } from "@/hooks/use-address"
import { useTarget } from "@/hooks/use-target"
import type { ZapRuleType } from "@/lib/api/models"
import { useZapRuleStats } from "@/lib/api/zap-rules"
import { useSession } from "@/lib/auth/session"
import { tabHref, ZAP_PAGE } from "@/lib/navigation"
import { cn, returnFocusTo } from "@/lib/utils"

const VIEWS = ["table", "cards", "flow"] as const satisfies (View | "flow")[]
const AVAILABILITIES = ["AVAILABLE", "UNAVAILABLE"] as const
const SORTABLE = ["label"]
const STAGE_IDS = STAGES.map(({ id }) => id)

type Filters = {
  stage: Stage | undefined
  availability: (typeof AVAILABILITIES)[number] | undefined
}

/** What this ZAP can do. Administrators also learn what is missing. */
export function CapabilitiesCatalog() {
  const canManage = useSession().can("zap:manage")
  const { capabilities, loading, error, refetch } = useCapabilities()
  const rules = useZapRuleStats()
  const asked = useAddressed()
  const [view, setView] = React.useState(asked.oneOf("view", VIEWS) ?? "table")
  const details = useTarget<Capability>()
  const detailsTrigger = React.useRef<Element | null>(null)
  const actionsFor = useCatalogActions()

  const list = useListState<Filters>({
    search: asked.text("search"),
    filters: {
      stage: asked.oneOf("stage", STAGE_IDS),
      availability: asked.oneOf("availability", AVAILABILITIES),
    },
  })
  const { stage, availability } = list.filters
  useKeepAddress(ZAP_PAGE, "capabilities", {
    view: view === "table" ? undefined : view,
    search: list.params.search,
    stage,
    availability,
  })

  const fits = (capability: Capability) =>
    (!stage || capability.stage === stage) &&
    (!availability || capability.available === (availability === "AVAILABLE"))
  const page = useLocalPage({
    data: capabilities.filter(fits),
    loading,
    searchKey: "label",
    list,
  })
  const matches = (capability: Capability) =>
    fits(capability) &&
    capability.label
      .toLowerCase()
      .includes((list.params.search ?? "").toLowerCase())

  const openDetails = (capability: Capability) => {
    detailsTrigger.current = document.activeElement
    details.show(capability)
  }
  const actions = (capability: Capability) =>
    actionsFor({
      href: capabilityHref(capability.name),
      copy: { label: "Copy add-ons", value: capability.addOns.join(", ") },
      documentationUrl: capability.documentationUrl,
      onOpen: () => openDetails(capability),
    })

  const columns: Column<Capability>[] = [
    {
      accessorKey: "label",
      header: "Capability",
      enableHiding: false,
      cell: ({ row: { original } }) => (
        <RowTitle
          title={original.label}
          subtitle={original.description}
          media={<CapabilityIcon capability={original} />}
          onOpen={() => openDetails(original)}
        />
      ),
    },
    {
      id: "stage",
      header: "Step of a test",
      cell: ({ row: { original } }) => {
        const { step, label } = stageOf(original.name)
        return (
          <span className="flex items-center gap-2 text-sm">
            <span
              aria-hidden
              className="flex size-5 items-center justify-center rounded-full border text-xs tabular-nums"
            >
              {step}
            </span>
            {label}
          </span>
        )
      },
    },
    {
      id: "traffic",
      header: "The target receives",
      cell: ({ row }) => (
        <span className="text-sm">{TRAFFIC[row.original.traffic].label}</span>
      ),
    },
    {
      id: "browser",
      header: "Browser",
      cell: ({ row }) => (
        <span className="text-sm text-muted-foreground">
          {row.original.browser ? "Needs one" : "No"}
        </span>
      ),
    },
    {
      id: "addOns",
      header: "Add-ons",
      cell: ({ row }) => (
        <span className="font-mono text-xs text-muted-foreground">
          {row.original.addOns.join(", ")}
        </span>
      ),
    },
    {
      id: "available",
      header: "Availability",
      cell: ({ row }) => (
        <AvailabilityBadge
          value={row.original.available ? "AVAILABLE" : "UNAVAILABLE"}
        />
      ),
    },
    {
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      cell: ({ row: { original } }) => (
        <div className="text-right">
          <ActionsMenu
            label={`Actions for ${original.label}`}
            actions={actions(original)}
          />
        </div>
      ),
    },
  ]

  const toolbar = {
    searchLabel: "Search by name",
    filters: (
      <>
        <FilterSelect
          label="Step"
          all="All steps"
          options={STAGE_IDS}
          value={stage}
          onChange={(value) => list.setFilter("stage", value)}
          format={(value) => STAGES.find(({ id }) => id === value)?.label ?? value}
        />
        <FilterSelect
          label="Availability"
          all="Any availability"
          options={AVAILABILITIES}
          value={availability}
          onChange={(value) => list.setFilter("availability", value)}
        />
      </>
    ),
  }
  const shared = {
    label: "ZAP capabilities",
    ...page,
    ...toolbar,
    empty: { icon: Blocks, title: "Nothing is known yet", description: "" },
    getRowId: ({ name }: Capability) => name,
  }

  return (
    <>
      <SectionHeader
        title="Capabilities"
        description="What this ZAP can do, from the first step of a test to the last."
      >
        {canManage ? <ReadAgain /> : null}
        <ViewToggle
          value={view}
          onChange={setView}
          extra={{ value: "flow", label: "Test flow", icon: Workflow }}
        />
      </SectionHeader>

      {error && capabilities.length === 0 ? (
        <AiLoadError error={error} onRetry={() => void refetch()} />
      ) : !loading && capabilities.length === 0 ? (
        <EmptyState
          icon={Blocks}
          title="Nothing is known yet"
          description="What ZAP can do is read when its connection is checked."
        >
          <Button size="sm" variant="outline" asChild>
            <Link href={tabHref(ZAP_PAGE, "overview")}>See the connection</Link>
          </Button>
        </EmptyState>
      ) : (
        <>
          <Figures
            capabilities={loading ? undefined : capabilities}
            rules={rules.data?.byType}
            filters={list.filters}
            onFilter={list.setFilter}
          />
          {view === "table" ? (
            <DataTable
              {...shared}
              columns={columns}
              sortable={SORTABLE}
              onRowClick={openDetails}
            />
          ) : view === "cards" ? (
            <DataCards {...shared}>
              {(capability) => (
                <CapabilityCard
                  capability={capability}
                  actions={actions(capability)}
                  onOpen={() => openDetails(capability)}
                />
              )}
            </DataCards>
          ) : (
            <div className="flex flex-col gap-4">
              <ListToolbar list={list} {...toolbar} />
              {loading ? (
                <Skeleton className="h-96 rounded-3xl" aria-busy="true" />
              ) : capabilities.some(matches) ? (
                <Card>
                  <CardContent>
                    <CapabilityFlow
                      capabilities={capabilities}
                      matches={matches}
                      onOpen={openDetails}
                    />
                  </CardContent>
                </Card>
              ) : (
                <NoMatch onClear={list.reset} />
              )}
            </div>
          )}
        </>
      )}

      <Learn
        title="Understand a test"
        description="What to choose, and what to expect."
        lessons={LESSONS}
      />

      {details.target ? (
        <CapabilitySheet
          key={details.target.name}
          capability={details.target}
          capabilities={capabilities}
          open={details.open}
          onOpenChange={details.onOpenChange}
          onCloseAutoFocus={(event) => returnFocusTo(detailsTrigger.current)(event)}
        />
      ) : null}
    </>
  )
}

function CapabilityIcon({
  capability: { icon: Icon, available },
}: {
  capability: Capability
}) {
  return (
    <span
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-xl",
        available ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
      )}
    >
      <Icon className="size-4" aria-hidden="true" />
    </span>
  )
}

function Figures({
  capabilities,
  rules,
  filters,
  onFilter,
}: {
  /** Undefined while loading. */
  capabilities?: Capability[]
  rules?: { type: ZapRuleType; count: number }[]
  filters: Filters
  onFilter: <Name extends keyof Filters>(name: Name, value: Filters[Name]) => void
}) {
  const loading = !capabilities
  const count = (test: (capability: Capability) => boolean) =>
    capabilities?.filter(test).length
  const checks = (type: ZapRuleType) => ({
    value: rules && (rules.find((entry) => entry.type === type)?.count ?? 0),
    href: `${tabHref(ZAP_PAGE, "rules")}&type=${type}`,
  })
  /** Pressed again, a figure shows everything. */
  const toggle = <Name extends keyof Filters>(
    name: Name,
    value: NonNullable<Filters[Name]>,
  ) => ({
    loading,
    pressed: filters[name] === value,
    onPress: () => onFilter(name, filters[name] === value ? undefined : value),
  })
  const inStage = (stage: Stage) => ({
    value: count((entry) => entry.stage === stage && entry.available),
    ...toggle("stage", stage),
  })

  return (
    <KpiRow>
      <Kpi
        title="Available"
        value={count(({ available }) => available)}
        description={capabilities ? `Of ${capabilities.length} that Vunlera uses` : "In this ZAP"}
        icon={CircleCheck}
        {...toggle("availability", "AVAILABLE")}
      />
      <Kpi
        title="Unavailable"
        value={count(({ available }) => !available)}
        description="An add-on is missing"
        icon={CircleDashed}
        tone="warning"
        {...toggle("availability", "UNAVAILABLE")}
      />
      <Kpi
        title="Explorers"
        description="Find pages and forms"
        icon={Compass}
        {...inStage("EXPLORE")}
      />
      <Kpi
        title="API formats"
        description="Learned from a file"
        icon={FileCode2}
        {...inStage("IMPORT")}
      />
      <Kpi
        title="Passive alerts"
        description="Found by reading"
        icon={Eye}
        {...checks("PASSIVE")}
      />
      <Kpi
        title="Active alerts"
        description="Found by attacking"
        icon={Bug}
        {...checks("ACTIVE")}
      />
    </KpiRow>
  )
}

const LESSONS: Lesson[] = [
  {
    question: "Does every test need all the steps?",
    answer:
      "No. Signing in is only needed when pages are behind a login, and importing a description only for an API. Exploring and observing always come before an attack: ZAP can only test what it has found.",
  },
  {
    question: "Which spider should I choose?",
    answer:
      "The spider is fast and suits pages built by the server. When the application builds its pages with JavaScript, use the client spider: ZAP recommends it over the Ajax spider. The spider and a browser one complete each other.",
  },
  {
    question: "Can a test damage the target?",
    answer:
      "The passive scan sends nothing. Exploring sends the requests of a visitor, forms included. The active scan sends real attacks: only use it on applications you are allowed to test.",
  },
  {
    question: "Why is a capability unavailable?",
    answer:
      "Each one is made of ZAP add-ons. When one of them is not installed, the capability cannot be used. An administrator installs it from the ZAP Marketplace, then checks the connection.",
  },
]
