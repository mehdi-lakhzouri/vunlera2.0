"use client"

import { BookOpenCheck, LibraryBig } from "lucide-react"

import { Extract } from "@/components/knowledge/extract"
import { EmptyState } from "@/components/shared/empty-state"
import { LoadError } from "@/components/shared/load-error"
import { Panel } from "@/components/shared/panel"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { ExternalLink } from "@/components/zap/rules/rule-details"
import { useFindingGuidance } from "@/lib/api/findings"
import type {
  Guidance,
  KnowledgeMatch,
  KnowledgePassage,
  KnowledgeSource,
} from "@/lib/api/models"

/** Why an extract is here: an exact link, or a computation that nobody checked. */
const MATCHES: Record<KnowledgeMatch, { label: string; hint: string; exact: boolean }> = {
  SAME_CWE: {
    label: "Same CWE",
    hint: "This document is about the same weakness.",
    exact: true,
  },
  CITED: {
    label: "Cited by ZAP",
    hint: "ZAP names this document for this alert.",
    exact: true,
  },
  BROADER_CWE: {
    label: "Broader CWE",
    hint: "This document is about a wider family of weaknesses.",
    exact: false,
  },
  RELATED: {
    label: "Related topic",
    hint: "Close in meaning to this alert. Nobody checked that it applies.",
    exact: false,
  },
}

const GROUPS = [
  { key: "fix", title: "Fix it" },
  { key: "weakness", title: "Understand the weakness" },
  { key: "risk", title: "Situate the risk" },
] as const

export function GuidancePanel({ findingId }: { findingId: string }) {
  return (
    <Panel
      title="Guidance"
      icon={BookOpenCheck}
      description="Extracts of OWASP and MITRE about this kind of weakness. They were not written for this finding."
    >
      <Content findingId={findingId} />
    </Panel>
  )
}

function Content({ findingId }: { findingId: string }) {
  const { data, error, refetch } = useFindingGuidance(findingId)
  if (error && !data) {
    return <LoadError error={error} onRetry={() => void refetch()} />
  }
  if (!data) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        <Skeleton className="h-5 w-24" />
        <Skeleton className="h-32 rounded-2xl" />
      </div>
    )
  }
  if (!data.builtAt) {
    return (
      <EmptyState
        icon={LibraryBig}
        title="No knowledge base yet"
        description="An administrator fills it from the AI settings, in the Knowledge tab."
      />
    )
  }
  return <Extracts guidance={data} />
}

function Extracts({ guidance }: { guidance: Guidance }) {
  const groups = GROUPS.filter(({ key }) => guidance[key].length > 0)
  const names = new Map(guidance.sources.map((source) => [source.source, source]))
  return (
    <div className="flex flex-col gap-5">
      {guidance.complete ? null : (
        <Alert>
          <LibraryBig />
          <AlertTitle>The search is not available</AlertTitle>
          <AlertDescription>
            Only the documents that name this CWE are shown. Related extracts may be missing.
          </AlertDescription>
        </Alert>
      )}
      {groups.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No document is close enough to this alert to be shown.
        </p>
      ) : null}
      {groups.map(({ key, title }) => (
        <section key={key} className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">{title}</h3>
          <Accordion type="multiple">
            {guidance[key].map((passage) => (
              <Passage key={passage.id} passage={passage} source={names.get(passage.source)} />
            ))}
          </Accordion>
        </section>
      ))}
      <Notices sources={guidance.sources} />
    </div>
  )
}

function Passage({
  passage,
  source,
}: {
  passage: KnowledgePassage
  source?: KnowledgeSource
}) {
  const { label, hint, exact } = MATCHES[passage.match]
  return (
    <AccordionItem value={passage.id}>
      <AccordionTrigger>
        <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <span className="min-w-0">
            <span className="block break-words">{passage.headings.at(-1) ?? passage.title}</span>
            <span className="mt-0.5 block text-xs font-normal break-words text-muted-foreground">
              {[source?.name, passage.headings.length > 0 ? passage.title : null]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </span>
          <Badge variant={exact ? "secondary" : "outline"}>{label}</Badge>
        </span>
      </AccordionTrigger>
      <AccordionContent>
        <div className="flex flex-col gap-3">
          <Extract>{passage.content}</Extract>
          <p className="text-xs text-muted-foreground">{hint}</p>
          <ExternalLink href={passage.url}>Read the original</ExternalLink>
        </div>
      </AccordionContent>
    </AccordionItem>
  )
}

/** The licences ask for it, wherever an extract is shown. */
const Notices = ({ sources }: { sources: KnowledgeSource[] }) =>
  sources.length > 0 ? (
    <footer className="flex flex-col gap-1 border-t pt-4 text-xs text-pretty text-muted-foreground">
      {sources.map(({ source, name, homeUrl, license, licenseUrl, notice }) => (
        <p key={source}>
          <NoticeLink href={homeUrl}>{name}</NoticeLink>,{" "}
          <NoticeLink href={licenseUrl}>{license}</NoticeLink>. {notice}
        </p>
      ))}
    </footer>
  ) : null

const NoticeLink = ({ href, children }: { href: string; children: string }) => (
  <a
    href={href}
    target="_blank"
    rel="noreferrer"
    className="rounded-sm underline underline-offset-2 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30"
  >
    {children}
  </a>
)
