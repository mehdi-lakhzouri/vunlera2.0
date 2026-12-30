import { CircleHelp, FileSearch, Sparkles, TriangleAlert } from "lucide-react"

import {
  CATEGORIES,
  LIMITATIONS,
  readingText,
  SOURCES,
  whyItStopped,
} from "@/components/findings/analysis/analysis-meta"
import { evidenceHref } from "@/components/findings/finding-meta"
import { AgentRunStatusBadge, ProposedVerdictBadge } from "@/components/shared/badges"
import { DetailField, DetailSection } from "@/components/shared/detail-sheet"
import { Panel } from "@/components/shared/panel"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ExternalLink } from "@/components/zap/rules/rule-details"
import type {
  Analysis,
  AnalysisEvidence,
  AnalysisProposal,
  Finding,
} from "@/lib/api/models"
import { replaceAddress } from "@/lib/navigation"
import { formatDateTime } from "@/lib/utils"

/** Written by a model from what a tested application answered: it is only shown as text. */
export function AnalysisResult({
  finding,
  proposal,
  children,
}: {
  finding: Finding
  proposal: AnalysisProposal
  /** The decision of a person, right after what is proposed. */
  children: React.ReactNode
}) {
  const { excerpts, limitations, openQuestions, supporting, contradicting, knowledge } = proposal
  return (
    <>
      <Panel
        icon={Sparkles}
        title="What the AI proposes"
        description="It is not a decision, and it can be wrong. ZAP does not take part in it."
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <ProposedVerdictBadge value={proposal.proposedVerdict} />
            <span className="text-sm text-muted-foreground">
              {whyItStopped(proposal)}
            </span>
          </div>
          <p className="max-w-prose text-sm leading-relaxed break-words whitespace-pre-line">
            {proposal.justification}
          </p>
          {excerpts.length > 0 ? (
            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-medium">What it relies on</h3>
              <p className="text-xs text-muted-foreground">
                Vunlera found these words in the stored evidence. Their meaning is still
                for you to judge.
              </p>
              <ul className="flex flex-col gap-2">
                {excerpts.map((excerpt) => (
                  <li
                    key={excerpt}
                    className="rounded-xl border bg-muted/50 px-3 py-2 font-mono text-xs break-all whitespace-pre-wrap"
                  >
                    {excerpt}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </Panel>
      {limitations.length > 0 ? (
        <Alert>
          <TriangleAlert />
          <AlertTitle>What this analysis lacks</AlertTitle>
          <AlertDescription>
            <ul className="flex list-disc flex-col gap-1 pl-4">
              {limitations.map((limitation) => (
                <li key={limitation}>{LIMITATIONS[limitation]}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}
      {children}
      {openQuestions.length > 0 ? (
        <Panel
          icon={CircleHelp}
          title="What it could not answer"
          description="Questions to check by hand."
        >
          <ul className="flex list-disc flex-col gap-1.5 pl-4 text-sm">
            {openQuestions.map((question) => (
              <li key={question} className="break-words">
                {question}
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
      {supporting.length + contradicting.length > 0 ? (
        <Panel
          icon={FileSearch}
          title="Evidence it cites"
          description="Alerts of this finding, under the names that the text uses."
        >
          <div className="flex flex-col gap-5">
            <Cited title="For the proposal" items={supporting} finding={finding} />
            <Cited title="Against it" items={contradicting} finding={finding} />
          </div>
        </Panel>
      ) : null}
      {knowledge.length > 0 ? (
        <Panel
          title="Documents it cites"
          description="They explain the weakness. They prove nothing about this finding."
        >
          <ul className="flex flex-col gap-2 text-sm">
            {knowledge.map(({ reference, title, url }) => (
              <li key={`${reference}${title}`} className="flex flex-wrap items-center gap-2">
                <Reference>{reference}</Reference>
                {url ? <ExternalLink href={url}>{title}</ExternalLink> : title}
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
    </>
  )
}

const Reference = ({ children }: { children: string | null }) =>
  children ? (
    <Badge variant="outline" className="font-mono">
      {children}
    </Badge>
  ) : null

const Cited = ({
  title,
  items,
  finding,
}: {
  title: string
  items: AnalysisEvidence[]
  finding: Finding
}) =>
  items.length > 0 ? (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{title}</h3>
      <ul className="flex flex-col gap-2">
        {items.map(({ alertId, reference, exchangeRead }, index) => (
          <li
            key={alertId}
            className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border px-3 py-2 text-sm"
          >
            <Reference>{reference}</Reference>
            <span className="flex-1 text-muted-foreground">
              {exchangeRead
                ? "Read with its request and its answer"
                : "Read as ZAP reported it, without its request"}
            </span>
            <Button
              variant="outline"
              size="sm"
              aria-label={`See the evidence ${reference ?? index + 1}`}
              onClick={() => replaceAddress(evidenceHref(finding, alertId))}
            >
              See it
            </Button>
          </li>
        ))}
      </ul>
    </section>
  ) : null

/** Who asked, what was read and which model answered. */
export function HowItWasMade({ item }: { item: Analysis }) {
  const { analysis, requestedBy, createdAt, status } = item
  return (
    <DetailSection title="How it was made">
      <DetailField label="Status">
        <AgentRunStatusBadge value={status} />
      </DetailField>
      <DetailField label="Asked by">{requestedBy?.name}</DetailField>
      <DetailField label="Asked on" wide>
        {formatDateTime(createdAt)}
      </DetailField>
      {analysis ? <Made proposal={analysis} /> : null}
    </DetailSection>
  )
}

function Made({ proposal }: { proposal: AnalysisProposal }) {
  const { category, consulted, versions } = proposal
  return (
    <>
      <DetailField label="Kind of finding" wide>
        {category ? CATEGORIES[category] : null}
      </DetailField>
      <DetailField label="What it read" wide>
        {consulted.length > 0 ? (
          <ul className="flex flex-col gap-1">
            {consulted.map((reading, index) => (
              <li key={index} className="flex flex-wrap justify-between gap-x-3">
                <span>
                  {SOURCES[reading.source]}
                  {reading.reference ? ` ${reading.reference}` : null}
                </span>
                <span className="font-normal text-muted-foreground">{readingText(reading)}</span>
              </li>
            ))}
          </ul>
        ) : (
          "Nothing"
        )}
      </DetailField>
      <DetailField label="Model" wide mono>
        {versions.models.join(", ") || "None was asked"}
      </DetailField>
      <DetailField label="Versions" wide>
        <span className="text-xs font-normal text-muted-foreground">
          Agent {versions.workflowVersion}, instructions {versions.promptVersion}
          {versions.skill ? `, ${versions.skill.name} ${versions.skill.version}` : null}
        </span>
      </DetailField>
    </>
  )
}
