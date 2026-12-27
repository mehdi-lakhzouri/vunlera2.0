"use client"

import * as React from "react"

import { AiLoadError } from "@/components/ai/ai-load-error"
import { ViewToggle } from "@/components/data-table/view-toggle"
import { FindingsFigures } from "@/components/findings/list/findings-figures"
import { FindingsList } from "@/components/findings/list/findings-list"
import {
  useFindingList,
  useKeepFindingList,
} from "@/components/findings/list/use-finding-list"
import { Learn, type Lesson } from "@/components/shared/learn"
import { PageHeader } from "@/components/shared/page-header"
import { useAddressed } from "@/hooks/use-address"
import { isAiUnavailable } from "@/lib/api/ai"
import { useFindings, useFindingStats } from "@/lib/api/findings"

const VIEWS = ["table", "cards"] as const

/** What the scans observed, in every project that one can open. */
export function FindingsOverview() {
  const asked = useAddressed()
  const [view, setView] = React.useState(asked.oneOf("view", VIEWS) ?? "table")
  const { list, query, statsQuery, address } = useFindingList()
  useKeepFindingList({ view: view === "table" ? undefined : view, ...address })
  const findings = useFindings(query)
  const stats = useFindingStats(statsQuery)
  // Every part of the page would say the same.
  const isDown = !findings.data && isAiUnavailable(findings.error)
  const isEmpty = stats.data?.total === 0 && !list.isFiltered

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Findings"
        description="What ZAP observed in your targets, grouped. Nobody has confirmed any of it yet."
      >
        <ViewToggle value={view} onChange={setView} />
      </PageHeader>
      {isDown ? (
        <AiLoadError
          error={findings.error}
          onRetry={() => {
            void findings.refetch()
            void stats.refetch()
          }}
        />
      ) : (
        <>
          {isEmpty ? null : (
            <FindingsFigures stats={stats.data} loading={stats.isPending} list={list} />
          )}
          <FindingsList list={list} query={findings} view={view} />
          <Learn
            title="Understand the findings"
            description="The words of this page, in short."
            lessons={LESSONS}
          />
        </>
      )}
    </div>
  )
}

const LESSONS: Lesson[] = [
  {
    question: "What is the difference between an alert and a finding?",
    answer:
      "ZAP raises an alert each time a rule reacts, on every page and in every scan. A finding groups the alerts about the same thing, so that you check it once.",
  },
  {
    question: "Is a finding a vulnerability?",
    answer:
      "Not yet. It is what a scanner observed. Someone still has to check it, and until then it stays “Not reviewed”.",
  },
  {
    question: "Severity or confidence?",
    answer:
      "The severity says how serious it would be if it were true. The confidence says how sure ZAP is. Both come from ZAP: neither is a verdict.",
  },
  {
    question: "A finding was not seen again. Is it fixed?",
    answer:
      "Not necessarily. The next scan may have visited fewer pages, or used other rules. Vunlera never marks a finding as fixed by itself.",
  },
  {
    question: "Why does a finding have no evidence?",
    answer:
      "Some rules write nothing, and the requests are only kept for some of the alerts. Older scans have none. It does not make the finding a false positive.",
  },
]
