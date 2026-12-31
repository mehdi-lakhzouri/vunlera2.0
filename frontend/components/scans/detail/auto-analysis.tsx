import Link from "next/link"
import { Sparkles } from "lucide-react"

import { AnalysisBlocked } from "@/components/findings/analysis/analysis-blocked"
import { count, findingsHref } from "@/components/findings/finding-meta"
import { Panel } from "@/components/shared/panel"
import { Button } from "@/components/ui/button"
import type { Scan } from "@/lib/api/models"
import { awaitsAnalysis } from "@/lib/api/scans"

/** What the agent was asked to look at when the scan ended. The findings hold the rest. */
export function AutoAnalysis({ scan }: { scan: Scan }) {
  const { projectId, targetId, id, summary } = scan
  const analysis = summary?.analysis
  return (
    <Panel
      title="AI analysis"
      icon={Sparkles}
      description="Started by itself when the scan ended."
    >
      <div className="flex flex-col items-start gap-3">
        <p className="text-sm text-pretty" role="status">
          {analysis
            ? told(analysis)
            : awaitsAnalysis(scan)
              ? "Starting the analyses…"
              : "The analyses did not start. Select the findings to analyse them."}
        </p>
        {analysis?.blocker ? <AnalysisBlocked blocker={analysis.blocker} /> : null}
        <Button variant="outline" size="sm" asChild>
          <Link href={findingsHref({ project: projectId, target: targetId, scan: id })}>
            Open the findings
          </Link>
        </Button>
      </div>
    </Panel>
  )
}

function told({
  started,
  left,
}: NonNullable<NonNullable<Scan["summary"]>["analysis"]>): string {
  if (started === 0 && left === 0) {
    return "Nothing new to analyse: the agent does not support these findings, or somebody already looked at them."
  }
  const begun =
    started > 0 ? `${count(started, "analysis", "analyses")} started.` : "No analysis started."
  return left > 0 ? `${begun} ${count(left, "finding")} left to analyse.` : begun
}
