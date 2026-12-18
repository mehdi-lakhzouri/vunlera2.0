"use client";

import * as React from "react";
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
import { ApiError } from "@/lib/api/client";
import { scanExecutionsApi } from "@/lib/api/endpoints";
import type {
  DiscoveredUrl,
  PaginationMeta,
  ScanDiscoverySummary,
} from "@/lib/api/types";
import { formatDate } from "./scan-risk-meta";

const PAGE_SIZE = 50;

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

export function ScopeBadge({ inScope }: { inScope: boolean }) {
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
 * Inline discovered-URLs table backed by the server-side list endpoint
 * (search / scope / source filters and real pagination), so large discovery
 * result sets never have to be loaded into the browser at once. The dedicated
 * /scans/[id]/discovered-urls page remains the full-screen view.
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
  const [rows, setRows] = React.useState<DiscoveredUrl[]>([]);
  const [pagination, setPagination] = React.useState<PaginationMeta | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [page, setPage] = React.useState(1);
  const [scopeFilter, setScopeFilter] = React.useState<ScopeFilter>("all");
  const [sourceFilter, setSourceFilter] = React.useState("all");
  const [searchInput, setSearchInput] = React.useState("");
  const [search, setSearch] = React.useState("");

  // Debounce the free-text search so we don't hit the API on every keystroke.
  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  React.useEffect(() => {
    let cancelled = false;
    // Synchronising a fetch lifecycle with the filter/page inputs; the loading
    // flag must flip before the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setError(null);
    scanExecutionsApi
      .discoveredUrls(scanId, {
        page,
        limit: PAGE_SIZE,
        sortOrder: "asc",
        ...(scopeFilter !== "all" ? { inScope: scopeFilter === "in" } : {}),
        ...(sourceFilter !== "all" ? { source: sourceFilter } : {}),
        ...(search ? { search } : {}),
      })
      .then(({ data, pagination: meta }) => {
        if (cancelled) return;
        setRows(data);
        setPagination(meta ?? null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(
          err instanceof ApiError
            ? err.message
            : "Could not load discovered URLs.",
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [scanId, page, scopeFilter, sourceFilter, search]);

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
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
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

      {error ? (
        <p className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
          {error}
        </p>
      ) : loading ? (
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-10 w-full rounded-xl" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <EmptyState type="discoveredUrls" />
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

      {!error && !loading && rows.length > 0 && (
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
