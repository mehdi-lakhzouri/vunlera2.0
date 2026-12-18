import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, LayoutGrid, Search, Table2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type {
  FindingConfidence,
  FindingRisk,
  ScanExecution,
  ZapFindingStatus,
} from "@/lib/api/types";
import { RISKS } from "./findings-summary-cards";
import { shortLabel } from "./findings-badges";

export const CONFIDENCES: FindingConfidence[] = ["HIGH", "MEDIUM", "LOW"];
export const STATUSES: ZapFindingStatus[] = [
  "NEEDS_REVIEW",
  "VALIDATED",
  "FALSE_POSITIVE",
];

export type FindingsViewMode = "table" | "cards";

export function FindingsFiltersToolbar({
  search,
  onSearchChange,
  risk,
  onRiskChange,
  confidence,
  onConfidenceChange,
  status,
  onStatusChange,
  aiVerdict,
  onAiVerdictChange,
  scanId,
  onScanIdChange,
  scans,
  projectId,
  onProjectIdChange,
  targetId,
  onTargetIdChange,
  viewMode,
  onViewModeChange,
  loading,
  resultCount,
  page,
  totalPages,
  onPageChange,
}: {
  search: string;
  onSearchChange: (value: string) => void;
  risk: FindingRisk | "ALL";
  onRiskChange: (value: FindingRisk | "ALL") => void;
  confidence: FindingConfidence | "ALL";
  onConfidenceChange: (value: FindingConfidence | "ALL") => void;
  status: ZapFindingStatus | "ALL";
  onStatusChange: (value: ZapFindingStatus | "ALL") => void;
  aiVerdict:
    | "ALL"
    | "TRUE_POSITIVE"
    | "FALSE_POSITIVE"
    | "INCONCLUSIVE"
    | "NO_VERDICT";
  onAiVerdictChange: (
    value:
      | "ALL"
      | "TRUE_POSITIVE"
      | "FALSE_POSITIVE"
      | "INCONCLUSIVE"
      | "NO_VERDICT",
  ) => void;
  scanId: string;
  onScanIdChange: (value: string) => void;
  scans: ScanExecution[];
  projectId: string;
  onProjectIdChange: (value: string) => void;
  targetId: string;
  onTargetIdChange: (value: string) => void;
  viewMode: FindingsViewMode;
  onViewModeChange: (value: FindingsViewMode) => void;
  loading: boolean;
  resultCount: number;
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}) {
  const fieldControlClass =
    "h-10 w-full rounded-lg border-border/70 bg-background shadow-xs";
  const monoControlClass = `${fieldControlClass} font-mono text-xs`;

  return (
    <Card className="animate-fade-in-up border-border/80 bg-card shadow-sm">
      <CardContent className="space-y-5 p-4 sm:p-5 lg:p-6">
        <div className="grid gap-4 xl:grid-cols-[minmax(20rem,1fr)_auto] xl:items-end">
          <FilterField label="Search" htmlFor="findings-search">
            <div className="relative min-w-0">
              <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="findings-search"
                value={search}
                onChange={(event) => onSearchChange(event.target.value)}
                placeholder="Title, URL, parameter..."
                className="h-11 rounded-lg border-border/70 bg-background pl-9 shadow-xs"
              />
            </div>
          </FilterField>

          <FilterField
            label="View"
            htmlFor="findings-view-table"
            className="xl:items-end"
          >
            <ToggleGroup
              type="single"
              value={viewMode}
              onValueChange={(value) =>
                value && onViewModeChange(value as FindingsViewMode)
              }
              variant="outline"
              size="sm"
              spacing={0}
              aria-label="Findings view"
              className="w-full justify-self-start rounded-lg border bg-background shadow-xs sm:w-fit xl:justify-self-end"
            >
              <ToggleGroupItem
                id="findings-view-table"
                value="table"
                aria-label="Table view"
                className="h-10 flex-1 gap-1.5 rounded-l-lg px-4 sm:flex-none"
              >
                <Table2 className="size-4" />
                <span>Table</span>
              </ToggleGroupItem>
              <ToggleGroupItem
                value="cards"
                aria-label="Cards view"
                className="h-10 flex-1 gap-1.5 rounded-r-lg px-4 sm:flex-none"
              >
                <LayoutGrid className="size-4" />
                <span>Cards</span>
              </ToggleGroupItem>
            </ToggleGroup>
          </FilterField>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          <FilterField label="Scan batch" htmlFor="findings-scan-batch">
            <Select value={scanId || "ALL"} onValueChange={(value) => onScanIdChange(value === "ALL" ? "" : value)}>
              <SelectTrigger id="findings-scan-batch" className={fieldControlClass}>
                <SelectValue placeholder="All scan batches" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All scan batches</SelectItem>
                {scans.map((scan) => (
                  <SelectItem key={scan.id} value={scan.id}>
                    {scan.scanProfile.name} · {scan.findingsCount} · {scan.id.slice(-8)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>

          <FilterField label="AI verdict" htmlFor="findings-ai-verdict">
            <Select
              value={aiVerdict}
              onValueChange={(value) =>
                onAiVerdictChange(
                  value as
                    | "ALL"
                    | "TRUE_POSITIVE"
                    | "FALSE_POSITIVE"
                    | "INCONCLUSIVE"
                    | "NO_VERDICT",
                )
              }
            >
              <SelectTrigger id="findings-ai-verdict" className={fieldControlClass}>
                <SelectValue placeholder="All AI verdicts" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All AI verdicts</SelectItem>
                <SelectItem value="TRUE_POSITIVE">True positive</SelectItem>
                <SelectItem value="FALSE_POSITIVE">False positive</SelectItem>
                <SelectItem value="INCONCLUSIVE">Inconclusive</SelectItem>
                <SelectItem value="NO_VERDICT">No verdict</SelectItem>
              </SelectContent>
            </Select>
          </FilterField>

          <FilterField label="Risk" htmlFor="findings-risk">
            <Select
              value={risk}
              onValueChange={(value) => onRiskChange(value as FindingRisk | "ALL")}
            >
              <SelectTrigger id="findings-risk" className={fieldControlClass}>
                <SelectValue placeholder="All risks" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All risks</SelectItem>
                {RISKS.map((item) => (
                  <SelectItem key={item} value={item}>
                    {item}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>

          <FilterField label="Confidence" htmlFor="findings-confidence">
            <Select
              value={confidence}
              onValueChange={(value) =>
                onConfidenceChange(value as FindingConfidence | "ALL")
              }
            >
              <SelectTrigger id="findings-confidence" className={fieldControlClass}>
                <SelectValue placeholder="All confidence" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All confidence</SelectItem>
                {CONFIDENCES.map((item) => (
                  <SelectItem key={item} value={item}>
                    {item}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>

          <FilterField label="Analyst status" htmlFor="findings-status">
            <Select
              value={status}
              onValueChange={(value) =>
                onStatusChange(value as ZapFindingStatus | "ALL")
              }
            >
              <SelectTrigger id="findings-status" className={fieldControlClass}>
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All statuses</SelectItem>
                {STATUSES.map((item) => (
                  <SelectItem key={item} value={item}>
                    {shortLabel(item)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>

          <FilterField label="Project id" htmlFor="findings-project-id">
            <Input
              id="findings-project-id"
              value={projectId}
              onChange={(event) => onProjectIdChange(event.target.value)}
              placeholder="Project id"
              className={monoControlClass}
            />
          </FilterField>

          <FilterField label="Target id" htmlFor="findings-target-id">
            <Input
              id="findings-target-id"
              value={targetId}
              onChange={(event) => onTargetIdChange(event.target.value)}
              placeholder="Target id"
              className={monoControlClass}
            />
          </FilterField>
        </div>

        <div className="grid gap-3 border-t pt-4 text-sm text-muted-foreground lg:grid-cols-[1fr_auto_1fr] lg:items-center">
          <span className="font-medium text-foreground">
            {loading ? "Loading findings..." : `${resultCount} finding(s)`}
          </span>
          <div className="flex items-center justify-between gap-2 sm:justify-center">
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              disabled={loading || page <= 1}
              onClick={() => onPageChange(page - 1)}
              aria-label="Previous server batch"
            >
              <ChevronLeft className="size-4" />
            </Button>
            <span className="min-w-32 text-center text-xs sm:text-sm">
              Batch page {page} of {Math.max(totalPages, 1)}
            </span>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              disabled={loading || page >= totalPages}
              onClick={() => onPageChange(page + 1)}
              aria-label="Next server batch"
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>
          <span className="hidden justify-self-end text-right text-xs md:inline">
            {viewMode === "table"
              ? "Table view keeps sorting, columns, and selection."
              : "Cards view is optimized for reviewing finding context."}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

function FilterField({
  label,
  htmlFor,
  className,
  children,
}: {
  label: string;
  htmlFor: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      <Label
        htmlFor={htmlFor}
        className="mb-1.5 text-[11px] font-semibold uppercase text-muted-foreground"
      >
        {label}
      </Label>
      {children}
    </div>
  );
}
