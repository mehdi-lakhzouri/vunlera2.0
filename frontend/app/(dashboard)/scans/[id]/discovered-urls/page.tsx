"use client";

import * as React from "react";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Copy,
  Eye,
  ExternalLink,
  Globe,
  LayoutGrid,
  Link2,
  Loader2,
  MoreHorizontal,
  RefreshCw,
  ScanLine,
  Search,
  ShieldCheck,
  ShieldOff,
  Table2,
  Target as TargetIcon,
} from "lucide-react";
import { toast } from "sonner";

import { ApiError } from "@/lib/api/client";
import { scanExecutionsApi } from "@/lib/api/endpoints";
import type { DiscoveredUrl, ScanExecution } from "@/lib/api/types";
import { cn } from "@/lib/utils";
import type { ColumnDef } from "@/components/data-table/data-table";
import { DataTable } from "@/components/data-table/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

type ViewMode = "table" | "cards";
type ScopeFilter = "all" | "in" | "out";

const MAX_ROWS = 2000;
const PAGE_LIMIT = 200;

function errMessage(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback;
}

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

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

export default function DiscoveredUrlsPage() {
  const params = useParams<{ id: string }>();
  const scanId = params.id;
  const router = useRouter();

  const [scan, setScan] = React.useState<ScanExecution | null>(null);
  const [rows, setRows] = React.useState<DiscoveredUrl[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [reloading, setReloading] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [viewMode, setViewMode] = React.useState<ViewMode>("table");
  const [scopeFilter, setScopeFilter] = React.useState<ScopeFilter>("all");
  const [sourceFilter, setSourceFilter] = React.useState<string>("all");
  const [selected, setSelected] = React.useState<DiscoveredUrl | null>(null);

  const load = React.useCallback(async () => {
    setReloading(true);
    try {
      // The scan detail gives the page its header context (target/scope).
      const [{ data: scanData }, urls] = await Promise.all([
        scanExecutionsApi.detail(scanId),
        loadAllDiscoveredUrls(scanId),
      ]);
      setScan(scanData);
      setRows(urls);
    } catch (error) {
      toast.error(errMessage(error, "Could not load discovered URLs."));
    } finally {
      setLoading(false);
      setReloading(false);
    }
  }, [scanId]);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const sources = React.useMemo(() => {
    return Array.from(new Set(rows.map((row) => row.source))).sort();
  }, [rows]);

  const filtered = React.useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (scopeFilter === "in" && !row.inScope) return false;
      if (scopeFilter === "out" && row.inScope) return false;
      if (sourceFilter !== "all" && row.source !== sourceFilter) return false;
      if (normalized && !row.url.toLowerCase().includes(normalized)) return false;
      return true;
    });
  }, [rows, query, scopeFilter, sourceFilter]);

  const inScopeCount = React.useMemo(
    () => rows.filter((row) => row.inScope).length,
    [rows],
  );

  const columns: ColumnDef<DiscoveredUrl>[] = [
    {
      accessorKey: "url",
      header: "URL",
      cell: ({ row }) => (
        <div className="min-w-0 max-w-[560px]">
          <a
            href={row.original.url}
            target="_blank"
            rel="noreferrer"
            data-no-row-click
            className="block truncate text-sm font-medium hover:underline"
            title={row.original.url}
          >
            {row.original.url}
          </a>
          <p className="truncate text-[11px] text-muted-foreground">
            {urlPath(row.original.url)}
          </p>
        </div>
      ),
    },
    {
      id: "scope",
      header: "Scope",
      cell: ({ row }) => <ScopeBadge inScope={row.original.inScope} />,
    },
    {
      accessorKey: "source",
      header: "Source",
      cell: ({ row }) => (
        <Badge variant="outline" className="text-xs capitalize">
          {row.original.source.toLowerCase()}
        </Badge>
      ),
    },
    {
      id: "protectedRoute",
      header: "Coverage",
      cell: ({ row }) => (
        <ProtectedRouteBadge protectedRoute={row.original.protectedRoute} />
      ),
    },
    {
      accessorKey: "createdAt",
      header: "Discovered",
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-xs text-muted-foreground">
          {formatDate(row.original.createdAt)}
        </span>
      ),
    },
    {
      id: "actions",
      enableHiding: false,
      cell: ({ row }) => {
        const discoveredUrl = row.original;
        return (
          <div
            data-no-row-click
            className="text-right"
            onClick={(event) => event.stopPropagation()}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Actions for ${urlPath(discoveredUrl.url)}`}
                >
                  <MoreHorizontal className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem asChild>
                  <a
                    href={discoveredUrl.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-2"
                  >
                    <ExternalLink className="size-4" /> Open URL
                  </a>
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setSelected(discoveredUrl)}>
                  <Eye className="size-4" /> View details
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => void copyUrl(discoveredUrl.url)}
                >
                  <Copy className="size-4" /> Copy URL
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        );
      },
    },
  ];

  if (loading) return <DiscoveredUrlsSkeleton />;

  return (
    <div className="space-y-6">

        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 gap-3">
            <Button
              variant="ghost"
              size="icon-sm"
              className="mt-0.5 shrink-0"
              onClick={() => router.push(`/scans/${scanId}`)}
              aria-label="Back to scan"
            >
              <ArrowLeft className="size-4" />
            </Button>
            <div className="min-w-0 space-y-1.5">
              <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
                <Link2 className="size-5 text-muted-foreground" />
                Discovered URLs
              </h1>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                {scan && (
                  <span className="flex items-center gap-1.5">
                    <TargetIcon className="size-3.5 shrink-0" />
                    {scan.target.name}
                  </span>
                )}
                {scan && (
                  <span className="flex items-center gap-1.5">
                    <ScanLine className="size-3.5 shrink-0" />
                    {scan.scanProfile.name}
                  </span>
                )}
                <span>
                  {rows.length} URL{rows.length === 1 ? "" : "s"} · {inScopeCount}{" "}
                  in scope
                </span>
              </div>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={reloading}
            onClick={() => void load()}
          >
            {reloading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <RefreshCw className="size-4" />
            )}
            Refresh
          </Button>
        </div>

        <Card className="bg-card/80 shadow-sm">
          <CardContent className="p-3">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
              <div className="relative min-w-0 flex-1">
                <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search discovered URLs..."
                  className="h-10 pl-9"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value={scopeFilter}
                  onValueChange={(value) => setScopeFilter(value as ScopeFilter)}
                >
                  <SelectTrigger className="h-10 w-[150px]">
                    <SelectValue placeholder="Scope" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All URLs</SelectItem>
                    <SelectItem value="in">In scope</SelectItem>
                    <SelectItem value="out">Out of scope</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={sourceFilter} onValueChange={setSourceFilter}>
                  <SelectTrigger className="h-10 w-[140px]">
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
                <ToggleGroup
                  type="single"
                  value={viewMode}
                  onValueChange={(value) => {
                    if (value) setViewMode(value as ViewMode);
                  }}
                  variant="outline"
                  size="sm"
                  spacing={0}
                  aria-label="Discovered URLs view"
                  className="rounded-2xl"
                >
                  <ToggleGroupItem
                    value="table"
                    aria-label="Table view"
                    className="h-10 gap-1.5"
                  >
                    <Table2 className="size-4" />
                    <span className="hidden sm:inline">Table</span>
                  </ToggleGroupItem>
                  <ToggleGroupItem
                    value="cards"
                    aria-label="Cards view"
                    className="h-10 gap-1.5"
                  >
                    <LayoutGrid className="size-4" />
                    <span className="hidden sm:inline">Cards</span>
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between gap-3 text-xs text-muted-foreground">
              <span>{`${filtered.length} of ${rows.length} URL(s)`}</span>
              <span className="hidden sm:inline">
                {viewMode === "table"
                  ? "Table view keeps sorting and column controls."
                  : "Cards view is optimized for scanning URLs at a glance."}
              </span>
            </div>
          </CardContent>
        </Card>

        {viewMode === "table" ? (
          <DataTable
            columns={columns}
            data={filtered}
            getRowId={(row) => row.id}
            emptyType="discoveredUrls"
            onRowClick={(row) => setSelected(row)}
          />
        ) : (
          <UrlCardsView
            key={`${query}|${scopeFilter}|${sourceFilter}`}
            urls={filtered}
            onOpenDetail={setSelected}
          />
        )}

        <DiscoveredUrlDetailSheet
          url={selected}
          open={selected !== null}
          onOpenChange={(open) => !open && setSelected(null)}
        />
    </div>
  );
}

async function loadAllDiscoveredUrls(scanId: string): Promise<DiscoveredUrl[]> {
  const collected: DiscoveredUrl[] = [];
  let page = 1;
  // The endpoint caps limit at 200; accumulate pages up to MAX_ROWS so the
  // client-side table/cards stay responsive without silently hiding data.
  for (;;) {
    const { data, pagination } = await scanExecutionsApi.discoveredUrls(scanId, {
      page,
      limit: PAGE_LIMIT,
      sortOrder: "asc",
    });
    collected.push(...data);
    const hasMore = pagination?.hasNextPage ?? false;
    if (!hasMore || collected.length >= MAX_ROWS) break;
    page += 1;
  }
  return collected.slice(0, MAX_ROWS);
}

function ScopeBadge({ inScope }: { inScope: boolean }) {
  return inScope ? (
    <Badge
      variant="outline"
      className="gap-1 border-green-500/30 bg-green-500/10 text-xs text-green-600"
    >
      <ShieldCheck className="size-3" />
      In scope
    </Badge>
  ) : (
    <Badge variant="outline" className="gap-1 text-xs text-muted-foreground">
      <ShieldOff className="size-3" />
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

function UrlCardsView({
  urls,
  onOpenDetail,
}: {
  urls: DiscoveredUrl[];
  onOpenDetail: (url: DiscoveredUrl) => void;
}) {
  const [page, setPage] = React.useState(0);
  const [pageSize, setPageSize] = React.useState(12);

  if (urls.length === 0) {
    return <EmptyState type="discoveredUrls" />;
  }

  const pageCount = Math.max(1, Math.ceil(urls.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const paged = urls.slice(safePage * pageSize, (safePage + 1) * pageSize);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {paged.map((url) => (
          <Card
            key={url.id}
            role="button"
            tabIndex={0}
            onClick={(event) => {
              if ((event.target as HTMLElement).closest("[data-no-row-click]"))
                return;
              onOpenDetail(url);
            }}
            onKeyDown={(event) => {
              if (event.target !== event.currentTarget) return;
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onOpenDetail(url);
              }
            }}
            className="group/card h-full cursor-pointer transition-all hover:-translate-y-0.5 hover:shadow-lg hover:shadow-foreground/5 focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none"
          >
            <CardContent className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-[#D87757]/20 bg-[#D87757]/10 text-[#D87757]">
                  <Globe className="size-4" />
                </span>
                <ScopeBadge inScope={url.inScope} />
              </div>
              <div className="min-w-0">
                <p className="truncate font-mono text-xs font-medium" title={url.url}>
                  {url.url}
                </p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {urlPath(url.url)}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="outline" className="text-xs capitalize">
                    {url.source.toLowerCase()}
                  </Badge>
                  <ProtectedRouteBadge protectedRoute={url.protectedRoute} />
                </div>
                <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                  <CalendarClock className="size-3" />
                  {new Date(url.createdAt).toLocaleDateString()}
                </span>
              </div>
              <div className="flex items-center gap-2" data-no-row-click>
                <Button asChild size="sm" className="flex-1">
                  <a href={url.url} target="_blank" rel="noreferrer">
                    <ExternalLink className="size-4" />
                    Open
                  </a>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  onClick={() => onOpenDetail(url)}
                >
                  <Eye className="size-4" />
                  Details
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-card px-3 py-2">
        <div className="text-sm text-muted-foreground">{urls.length} card(s)</div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 text-sm text-muted-foreground">
            <span>Rows:</span>
            <Select
              value={String(pageSize)}
              onValueChange={(value) => {
                setPageSize(Number(value));
                setPage(0);
              }}
            >
              <SelectTrigger className="h-8 w-16">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[6, 12, 24, 48].map((size) => (
                  <SelectItem key={size} value={String(size)}>
                    {size}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <span className="text-sm text-muted-foreground">
            Page {safePage + 1} of {pageCount}
          </span>
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => setPage(0)}
              disabled={safePage === 0}
              aria-label="First page"
            >
              <ChevronsLeft className="size-4" />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => setPage(Math.max(0, safePage - 1))}
              disabled={safePage === 0}
              aria-label="Previous page"
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => setPage(Math.min(pageCount - 1, safePage + 1))}
              disabled={safePage >= pageCount - 1}
              aria-label="Next page"
            >
              <ChevronRight className="size-4" />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => setPage(pageCount - 1)}
              disabled={safePage >= pageCount - 1}
              aria-label="Last page"
            >
              <ChevronsRight className="size-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function DiscoveredUrlDetailSheet({
  url,
  open,
  onOpenChange,
}: {
  url: DiscoveredUrl | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="grid w-full grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0 sm:max-w-lg">
        <SheetHeader className="border-b bg-muted/25 p-6 pr-12 text-left">
          <div className="flex items-start gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl border bg-background text-primary ring-1 ring-border">
              <Globe className="size-5" />
            </span>
            <div className="min-w-0 space-y-1">
              <SheetTitle className="text-lg">Discovered URL</SheetTitle>
              <SheetDescription>
                A URL the ZAP Spider recorded during discovery.
              </SheetDescription>
            </div>
          </div>
        </SheetHeader>

        <div className="min-h-0 overflow-y-auto">
          {url && (
            <div className="space-y-4 p-6">
              <div className="space-y-1.5">
                <p className="text-xs font-medium uppercase text-muted-foreground">
                  Full URL
                </p>
                <div className="rounded-xl border bg-muted/20 px-3 py-2 font-mono text-xs break-all">
                  {url.url}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <ScopeBadge inScope={url.inScope} />
                <Badge variant="outline" className="text-xs capitalize">
                  {url.source.toLowerCase()}
                </Badge>
                <ProtectedRouteBadge protectedRoute={url.protectedRoute} />
              </div>

              <Separator />

              <div className="grid gap-3 sm:grid-cols-2">
                <DetailField label="Path" value={urlPath(url.url)} mono />
                <DetailField label="Source" value={url.source} />
                <DetailField
                  label="In scope"
                  value={url.inScope ? "Yes" : "No"}
                />
                <DetailField
                  label="Protected route"
                  value={
                    url.protectedRoute === true
                      ? "Yes"
                      : url.protectedRoute === false
                        ? "No"
                        : "Unknown"
                  }
                />
                <DetailField
                  label="Discovered"
                  value={formatDate(url.createdAt)}
                />
              </div>
            </div>
          )}
        </div>

        <SheetFooter className="border-t bg-background p-4">
          {url && (
            <div className="flex w-full flex-col gap-2 sm:flex-row">
              <Button className="flex-1" onClick={() => void copyUrl(url.url)}>
                <Copy className="size-4" />
                Copy URL
              </Button>
              <Button variant="outline" className="flex-1" asChild>
                <a href={url.url} target="_blank" rel="noreferrer">
                  <ExternalLink className="size-4" />
                  Open in new tab
                </a>
              </Button>
            </div>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function DetailField({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="rounded-2xl border bg-muted/25 px-3 py-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-1 truncate text-sm font-medium",
          mono && "font-mono text-xs",
        )}
        title={value}
      >
        {value}
      </p>
    </div>
  );
}

function DiscoveredUrlsSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-9 w-28" />
      </div>
      <Skeleton className="h-16 w-full rounded-2xl" />
      <Skeleton className="h-96 w-full rounded-2xl" />
    </div>
  );
}
