"use client";

import * as React from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { SCANNING_EMPTY_STATES } from "@/components/scanning/empty-states";
import { EmptyState } from "@/components/shared/empty-state";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Search,
  ShieldCheck,
  ShieldOff,
} from "lucide-react";
import { scanExecutionsApi } from "@/lib/sample-data";
import type { DiscoveredUrl, ScanDiscoverySummary } from "@/lib/scanning/types";
import { formatDate } from "./scan-risk-meta";

const PAGE_SIZE = 50;
const NO_ROWS: DiscoveredUrl[] = [];

type ScopeFilter = "all" | "in" | "out";

function urlPath(value: string) {
  try {
    const parsed = new URL(value);
    return `${parsed.pathname}${parsed.search}` || "/";
  } catch {
    return value;
  }
}

async function copyUrl(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    toast.success("URL copied.");
  } catch {
    toast.error("Could not copy URL.");
  }
}

function ScopeBadge({ inScope }: { inScope: boolean }) {
  return inScope ? (
    <Badge
      variant="outline"
      className="gap-1 border-green-500/30 bg-green-500/10 text-xs text-green-600 dark:text-green-400"
    >
      <ShieldCheck className="size-3" aria-hidden="true" />
      In scope
    </Badge>
  ) : (
    <Badge variant="outline" className="gap-1 text-xs text-muted-foreground">
      <ShieldOff className="size-3" aria-hidden="true" />
      Out of scope
    </Badge>
  );
}

function ProtectedRouteBadge({
  protectedRoute,
}: {
  protectedRoute: boolean | null;
}) {
  if (protectedRoute === true) {
    return (
      <Badge
        variant="outline"
        className="border-amber-500/30 bg-amber-500/10 text-xs text-amber-700 dark:text-amber-400"
      >
        PROTECTED ROUTE
      </Badge>
    );
  }
  if (protectedRoute === false) {
    return (
      <Badge variant="outline" className="text-xs text-muted-foreground">
        Shared
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="bg-muted text-xs text-muted-foreground">
      Unknown
    </Badge>
  );
}

/**
 * One page of the discovered URLs at a time, since a crawl can record
 * thousands. /scans/[id]/discovered-urls is the full-screen view.
 */
export function ScanDiscoveredUrlsTab({
  scanId,
  discovery,
  onOpenFullPage,
}: {
  scanId: string;
  discovery: ScanDiscoverySummary | undefined;
  onOpenFullPage: () => void;
}) {
  const [page, setPage] = React.useState(1);
  const [scopeFilter, setScopeFilter] = React.useState<ScopeFilter>("all");
  const [sourceFilter, setSourceFilter] = React.useState("all");
  const [search, setSearch] = React.useState("");

  const filters = {
    page,
    limit: PAGE_SIZE,
    inScope: scopeFilter === "all" ? undefined : scopeFilter === "in",
    source: sourceFilter === "all" ? undefined : sourceFilter,
    search: search.trim() || undefined,
  };
  const { data, isPending } = useQuery({
    queryKey: ["scanning", "scans", scanId, "discovered-urls", filters],
    queryFn: () => scanExecutionsApi.discoveredUrls(scanId, filters),
    placeholderData: keepPreviousData,
  });
  const rows = data?.data ?? NO_ROWS;
  const pagination = data?.pagination;

  const sources = discovery?.sourceCounts.map((entry) => entry.source) ?? [];
  const totalItems = pagination?.totalItems ?? rows.length;
  const totalPages = pagination?.totalPages ?? 1;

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
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Search URLs…"
              aria-label="Search discovered URLs"
              className="pl-9"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={scopeFilter}
              onValueChange={(value) => {
                setScopeFilter(value as ScopeFilter);
                setPage(1);
              }}
            >
              <SelectTrigger className="w-[140px]" aria-label="Scope filter">
                <SelectValue placeholder="Scope" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All URLs</SelectItem>
                <SelectItem value="in">In scope</SelectItem>
                <SelectItem value="out">Out of scope</SelectItem>
              </SelectContent>
            </Select>
            {sources.length > 0 && (
              <Select
                value={sourceFilter}
                onValueChange={(value) => {
                  setSourceFilter(value);
                  setPage(1);
                }}
              >
                <SelectTrigger className="w-[150px]" aria-label="Source filter">
                  <SelectValue placeholder="Source" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All sources</SelectItem>
                  {sources.map((source) => (
                    <SelectItem key={source} value={source}>
                      {source}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Button variant="outline" size="sm" onClick={onOpenFullPage}>
              <ArrowUpRight className="size-4" />
              Full view
            </Button>
          </div>
        </CardContent>
      </Card>

      {isPending ? (
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-10 w-full rounded-xl" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <EmptyState {...SCANNING_EMPTY_STATES.discoveredUrls} />
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader className="bg-muted/30">
              <TableRow className="border-b hover:bg-transparent">
                <TableHead className="h-10 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                  URL
                </TableHead>
                <TableHead className="h-10 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                  Scope
                </TableHead>
                <TableHead className="h-10 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                  Source
                </TableHead>
                <TableHead className="h-10 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                  Coverage
                </TableHead>
                <TableHead className="h-10 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                  Discovered
                </TableHead>
                <TableHead className="h-10">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="max-w-[440px] py-2.5">
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <a
                          href={row.url}
                          target="_blank"
                          rel="noreferrer"
                          className="block truncate font-mono text-xs font-medium hover:underline"
                        >
                          {urlPath(row.url)}
                        </a>
                      </TooltipTrigger>
                      <TooltipContent className="max-w-[520px] break-all">
                        {row.url}
                      </TooltipContent>
                    </Tooltip>
                  </TableCell>
                  <TableCell className="py-2.5">
                    <ScopeBadge inScope={row.inScope} />
                  </TableCell>
                  <TableCell className="py-2.5">
                    <Badge variant="outline" className="text-xs capitalize">
                      {row.source.toLowerCase()}
                    </Badge>
                  </TableCell>
                  <TableCell className="py-2.5">
                    <ProtectedRouteBadge
                      protectedRoute={row.protectedRoute}
                    />
                  </TableCell>
                  <TableCell className="py-2.5 text-xs whitespace-nowrap text-muted-foreground">
                    {formatDate(row.createdAt)}
                  </TableCell>
                  <TableCell className="py-2.5 text-right">
                    <div className="flex justify-end gap-1">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Copy ${urlPath(row.url)}`}
                            onClick={() => void copyUrl(row.url)}
                          >
                            <Copy className="size-3.5" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Copy URL</TooltipContent>
                      </Tooltip>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            asChild
                            aria-label={`Open ${urlPath(row.url)} in a new tab`}
                          >
                            <a href={row.url} target="_blank" rel="noreferrer">
                              <ExternalLink className="size-3.5" />
                            </a>
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Open in new tab</TooltipContent>
                      </Tooltip>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {rows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
          <span>
            {totalItems.toLocaleString()} URL{totalItems === 1 ? "" : "s"}
            {pagination ? ` · page ${pagination.page} of ${totalPages}` : ""}
          </span>
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon-sm"
              disabled={!pagination?.hasPreviousPage}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              aria-label="Previous page"
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              disabled={!pagination?.hasNextPage}
              onClick={() => setPage((current) => current + 1)}
              aria-label="Next page"
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
