"use client";

import type { ColumnDef } from "@/components/data-table/data-table";
import { DataTable } from "@/components/data-table/data-table";
import { Badge } from "@/components/ui/badge";
import { FindingScanBadges } from "../finding-scan-badges";
import { AiPriorityBadge } from "../finding-ai-badges";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Eye, MoreHorizontal } from "lucide-react";
import type { ZapFinding } from "@/lib/api/types";
import {
  FindingAiVerdictBadge,
  FindingStatusBadge,
  RiskBadge,
} from "./findings-badges";

function formatDate(value: string | null, style: "short" | "long" = "long") {
  if (!value) return "—";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: style === "short" ? "short" : "medium",
    ...(style === "long" ? { timeStyle: "short" as const } : {}),
  }).format(new Date(value));
}

export function FindingsDataTable({
  findings,
  loading,
  onOpen,
}: {
  findings: ZapFinding[];
  loading: boolean;
  onOpen: (finding: ZapFinding) => void;
}) {
  const columns: ColumnDef<ZapFinding>[] = [
    {
      id: "select",
      header: ({ table }) => (
        <Checkbox
          checked={table.getIsAllPageRowsSelected()}
          onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
          aria-label="Select all findings"
        />
      ),
      cell: ({ row }) => (
        <div data-no-row-click>
          <Checkbox
            checked={row.getIsSelected()}
            onCheckedChange={(value) => row.toggleSelected(!!value)}
            aria-label={`Select finding ${row.original.id}`}
          />
        </div>
      ),
      enableSorting: false,
      enableHiding: false,
    },
    {
      accessorKey: "risk",
      header: "Risk",
      cell: ({ row }) => (
        <div className="w-[5.75rem]">
          <RiskBadge risk={row.original.risk} />
        </div>
      ),
    },
    {
      accessorKey: "title",
      header: "Finding",
      cell: ({ row }) => (
        <div className="min-w-[16rem] max-w-[34rem] space-y-1.5 whitespace-normal py-0.5">
          <p className="line-clamp-1 text-sm font-semibold leading-5">
            {row.original.title}
          </p>
          <p className="line-clamp-1 break-all font-mono text-[11px] leading-4 text-muted-foreground">
            {(row.original.method ?? "GET").toUpperCase()} {row.original.displayUrl}
          </p>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
            <span className="max-w-[10rem] truncate font-medium text-foreground">
              {row.original.target.name}
            </span>
            <span>{formatDate(row.original.firstSeenAt, "short")}</span>
            {row.original.confidence ? (
              <Badge variant="outline" className="h-5 rounded-md px-1.5 text-[10px]">
                {row.original.confidence}
              </Badge>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <FindingScanBadges
              scanMode={row.original.scanMode}
              method={row.original.method}
              authContext={row.original.authContext}
              protectedRoute={row.original.protectedRoute}
              className="text-[10px]"
            />
            <AiPriorityBadge
              ai={row.original.ai}
              className="text-[10px]"
            />
          </div>
        </div>
      ),
    },
    {
      accessorKey: "parameter",
      header: "Param",
      cell: ({ row }) =>
        row.original.parameter ? (
          <div className="max-w-[7rem] whitespace-normal">
            <code className="block truncate rounded-md border bg-muted/60 px-1.5 py-0.5 text-[11px]">
              {row.original.parameter}
            </code>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    },
    {
      id: "aiVerdict",
      header: "AI",
      enableSorting: false,
      cell: ({ row }) => (
        <div className="w-[7.5rem]">
          <FindingAiVerdictBadge
            verdict={row.original.aiVerdict?.verdict ?? null}
          />
        </div>
      ),
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => (
        <div className="w-[8.5rem]">
          <FindingStatusBadge status={row.original.status} />
        </div>
      ),
    },
    {
      id: "actions",
      header: "",
      cell: ({ row }) => (
        <div data-no-row-click className="w-8">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label="Open finding actions">
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => onOpen(row.original)}>
                <Eye className="size-4" />
                View &amp; review
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ),
    },
  ];

  return (
    <DataTable
      columns={columns}
      data={findings}
      className="rounded-xl border bg-card p-2 shadow-sm"
      tableContainerClassName="rounded-lg border-border/70 bg-background"
      loading={loading}
      emptyType="findings"
      getRowId={(finding) => finding.id}
      onRowClick={onOpen}
    />
  );
}
