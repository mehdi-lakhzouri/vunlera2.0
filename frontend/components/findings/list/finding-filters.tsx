import { FilterSelect } from "@/components/data-table/filter-select"
import type { useListState } from "@/components/data-table/use-list-state"
import {
  ANALYSIS_STATE_VALUES,
  ANALYSIS_STATES,
  CONFIDENCES,
  EVIDENCE,
  EVIDENCE_VALUES,
  SEVERITIES,
  TRACKING_VALUES,
  TRACKINGS,
  VERDICT_VALUES,
} from "@/components/findings/finding-meta"
import {
  digits,
  type FindingListFilters,
  type FindingSort,
} from "@/components/findings/list/use-finding-list"
import { ProjectPicker, ScanPicker, TargetPicker } from "@/components/forms/search-select"
import { Input } from "@/components/ui/input"
import { useProject } from "@/lib/api/projects"
import { useScan } from "@/lib/api/scans"
import { useProjectTarget } from "@/lib/api/targets"
import { humanize } from "@/lib/utils"

export type FindingList = ReturnType<
  typeof useListState<FindingListFilters, FindingSort>
>

export function FindingFilters({ list }: { list: FindingList }) {
  const { filters, setFilter } = list
  return (
    <>
      <PlaceFilters list={list} />
      <FilterSelect
        label="ZAP severity"
        all="Any severity"
        options={SEVERITIES}
        value={filters.severity}
        onChange={(value) => setFilter("severity", value)}
      />
      <FilterSelect
        label="ZAP confidence"
        all="Any confidence"
        options={CONFIDENCES}
        value={filters.confidence}
        onChange={(value) => setFilter("confidence", value)}
        format={(value) =>
          value === "FALSE_POSITIVE" ? "False positive in ZAP" : humanize(value)
        }
      />
      <FilterSelect
        label="Seen"
        all="New and recurring"
        options={TRACKING_VALUES}
        value={filters.tracking}
        onChange={(value) => setFilter("tracking", value)}
        format={(value) => TRACKINGS[value].label}
      />
      <FilterSelect
        label="Evidence"
        all="Any evidence"
        options={EVIDENCE_VALUES}
        value={filters.evidence}
        onChange={(value) => setFilter("evidence", value)}
        format={(value) =>
          value === "NONE" ? "No evidence" : `${EVIDENCE[value].label} evidence`
        }
      />
      <FilterSelect
        label="AI verdict"
        all="Any AI verdict"
        options={VERDICT_VALUES}
        value={filters.verdict}
        onChange={(value) => setFilter("verdict", value)}
        format={(value) => `AI: ${humanize(value).toLowerCase()}`}
      />
      <FilterSelect
        label="Analysis"
        all="Any analysis"
        options={ANALYSIS_STATE_VALUES}
        value={filters.analysis}
        onChange={(value) => setFilter("analysis", value)}
        format={(value) => ANALYSIS_STATES[value]}
      />
      <Input
        aria-label="CWE number"
        placeholder="CWE"
        inputMode="numeric"
        className="h-9 w-20"
        value={filters.cwe ?? ""}
        onChange={({ target }) => setFilter("cwe", digits(target.value))}
      />
    </>
  )
}

/**
 * The address only holds identifiers: the names come from the API. Each choice opens
 * the next one, and changing it forgets what it held.
 */
function PlaceFilters({ list: { filters, setFilter } }: { list: FindingList }) {
  const { project: projectId = "", target: targetId = "", scan: scanId = "" } = filters
  const project = useProject(projectId, !!projectId)
  const target = useProjectTarget({ projectId, id: targetId }, !!targetId)
  const scan = useScan({ projectId, targetId, id: scanId }, !!scanId)
  const chosen = (id: string, name: string | undefined) =>
    id ? { id, label: name ?? "…" } : null
  return (
    <>
      <div className="w-52 max-sm:w-full">
        <ProjectPicker
          aria-label="Project"
          placeholder="All projects"
          clearable
          value={chosen(projectId, project.data?.name)}
          onChange={(option) => {
            setFilter("project", option?.id)
            setFilter("target", undefined)
            setFilter("scan", undefined)
          }}
        />
      </div>
      {projectId ? (
        <div className="w-52 max-sm:w-full">
          <TargetPicker
            aria-label="Target"
            placeholder="All targets"
            clearable
            projectId={projectId}
            value={chosen(targetId, target.data?.name)}
            onChange={(option) => {
              setFilter("target", option?.id)
              setFilter("scan", undefined)
            }}
          />
        </div>
      ) : null}
      {targetId ? (
        <div className="w-52 max-sm:w-full">
          <ScanPicker
            aria-label="Scan"
            placeholder="All scans"
            clearable
            targetId={targetId}
            value={chosen(scanId, scan.data?.name)}
            onChange={(option) => setFilter("scan", option?.id)}
          />
        </div>
      ) : null}
    </>
  )
}
