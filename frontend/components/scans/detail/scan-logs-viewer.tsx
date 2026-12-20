"use client";

import * as React from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { ChevronsUpDown, Copy, Search } from "lucide-react";
import type { ScanLog, ScanLogLevel } from "@/lib/scanning/types";
import { formatScanStatusLabel } from "@/lib/scans/status";
import { cn } from "@/lib/utils";
import { formatDate } from "./scan-risk-meta";

const LEVEL_CLASS: Record<ScanLogLevel, string> = {
  INFO: "bg-muted text-muted-foreground",
  WARN: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-500",
  ERROR: "border-destructive/40 bg-destructive/10 text-destructive",
};

async function copyText(value: string, message: string) {
  try {
    await navigator.clipboard.writeText(value);
    toast.success(message);
  } catch {
    toast.error("Could not copy to clipboard.");
  }
}

function logLine(log: ScanLog): string {
  const phase = log.phase ? ` [${log.phase}]` : "";
  return `${log.createdAt} ${log.level}${phase} ${log.message}`;
}

/**
 * Operational log viewer over the loaded log window: free-text search,
 * level filter, chronological/newest-first ordering, per-line and bulk copy,
 * and expandable structured details when the backend attached any.
 */
export function ScanLogsViewer({
  logs,
  logsTruncated,
}: {
  logs: ScanLog[];
  logsTruncated: boolean;
}) {
  const [query, setQuery] = React.useState("");
  const [level, setLevel] = React.useState<"all" | ScanLogLevel>("all");
  const [newestFirst, setNewestFirst] = React.useState(true);

  const visible = React.useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const filtered = logs.filter((log) => {
      if (level !== "all" && log.level !== level) return false;
      if (normalized && !log.message.toLowerCase().includes(normalized)) {
        return false;
      }
      return true;
    });
    return newestFirst ? [...filtered].reverse() : filtered;
  }, [logs, query, level, newestFirst]);

  return (
    <div className="space-y-3">
      <Card>
        <CardContent className="flex flex-col gap-3 p-3 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1">
            <Search
              className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search log messages…"
              aria-label="Search log messages"
              className="pl-9"
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Select
              value={level}
              onValueChange={(value) => setLevel(value as "all" | ScanLogLevel)}
            >
              <SelectTrigger className="w-[120px]" aria-label="Log level filter">
                <SelectValue placeholder="Level" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All levels</SelectItem>
                <SelectItem value="INFO">Info</SelectItem>
                <SelectItem value="WARN">Warning</SelectItem>
                <SelectItem value="ERROR">Error</SelectItem>
              </SelectContent>
            </Select>
            <div className="flex items-center gap-2">
              <Switch
                id="logs-newest-first"
                checked={newestFirst}
                onCheckedChange={setNewestFirst}
              />
              <Label
                htmlFor="logs-newest-first"
                className="text-xs text-muted-foreground"
              >
                Newest first
              </Label>
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={visible.length === 0}
              onClick={() =>
                void copyText(
                  visible.map(logLine).join("\n"),
                  `${visible.length} log line${visible.length === 1 ? "" : "s"} copied.`,
                )
              }
            >
              <Copy className="size-4" />
              Copy visible
            </Button>
          </div>
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        {visible.length} of {logs.length} loaded entr
        {logs.length === 1 ? "y" : "ies"}
        {logsTruncated
          ? " — the backend holds more; only the most relevant window is loaded."
          : ""}
      </p>

      <ScrollArea className="h-[480px] rounded-xl border bg-muted/20">
        <div className="space-y-1.5 p-3 font-mono text-xs">
          {visible.length === 0 ? (
            <p className="py-16 text-center text-muted-foreground">
              No log entries match the current filters.
            </p>
          ) : (
            visible.map((log) => <LogRow key={log.id} log={log} />)
          )}
        </div>
      </ScrollArea>
    </div>
  );
}

function LogRow({ log }: { log: ScanLog }) {
  const hasDetails =
    log.details !== null &&
    log.details !== undefined &&
    !(typeof log.details === "object" &&
      Object.keys(log.details as object).length === 0);

  const row = (
    <div
      className={cn(
        "group/log rounded-lg border bg-background px-3 py-2",
        log.level === "ERROR" && "border-destructive/30",
        log.level === "WARN" && "border-amber-500/30",
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline" className={cn("text-[10px]", LEVEL_CLASS[log.level])}>
          {log.level}
        </Badge>
        {log.phase && (
          <Badge variant="outline" className="text-[10px]">
            {formatScanStatusLabel(log.phase)}
          </Badge>
        )}
        <span className="text-muted-foreground">{formatDate(log.createdAt)}</span>
        <span className="ml-auto flex items-center gap-1">
          {hasDetails && (
            <CollapsibleTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                className="size-6"
                aria-label="Toggle log details"
              >
                <ChevronsUpDown className="size-3" />
              </Button>
            </CollapsibleTrigger>
          )}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                className="size-6 opacity-0 transition-opacity group-hover/log:opacity-100 focus-visible:opacity-100"
                aria-label="Copy log line"
                onClick={() => void copyText(logLine(log), "Log line copied.")}
              >
                <Copy className="size-3" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Copy log line</TooltipContent>
          </Tooltip>
        </span>
      </div>
      <p className="mt-1.5 break-words whitespace-pre-wrap">{log.message}</p>
      {hasDetails && (
        <CollapsibleContent>
          <pre className="mt-2 max-h-56 overflow-auto rounded-lg border bg-muted/30 p-2 text-[11px]">
            {JSON.stringify(log.details, null, 2)}
          </pre>
        </CollapsibleContent>
      )}
    </div>
  );

  return hasDetails ? <Collapsible>{row}</Collapsible> : row;
}
