"use client";

import type * as React from "react";
import { Activity, Copy, Layers3, Loader2, Plus } from "lucide-react";

import type { Target } from "@/lib/api/types";
import { cn } from "@/lib/utils";
import { animations } from "@/lib/ui/animations";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export function TargetDetailSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-3">
          <Skeleton className="h-8 w-72" />
          <Skeleton className="h-4 w-96 max-w-full" />
        </div>
        <Skeleton className="h-9 w-40" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <Skeleton key={index} className="h-28 rounded-2xl" />
        ))}
      </div>
      <Skeleton className="h-10 w-80 max-w-full" />
      <div className="grid gap-4 xl:grid-cols-2">
        <Skeleton className="h-72 rounded-2xl" />
        <Skeleton className="h-72 rounded-2xl" />
      </div>
    </div>
  );
}

export function StatCard({
  icon,
  label,
  value,
  detail,
  className,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  detail: string;
  className?: string;
}) {
  return (
    <Card size="sm" className={className}>
      <CardHeader className="pb-0">
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-2xl">{value}</CardTitle>
      </CardHeader>
      <CardContent className="flex items-end justify-between gap-3">
        <p className="min-w-0 truncate text-xs text-muted-foreground">
          {detail}
        </p>
        <div className="shrink-0 rounded-xl bg-muted p-2 text-muted-foreground">
          {icon}
        </div>
      </CardContent>
    </Card>
  );
}

export function SectionHeading({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="space-y-1">
      <h2 className="font-semibold tracking-tight">{title}</h2>
      <p className="text-sm text-muted-foreground">{description}</p>
    </div>
  );
}

export function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div
      className={cn(
        "rounded-xl border bg-muted/20 px-3 py-2",
        animations.softTransition,
      )}
    >
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 truncate font-medium">{value}</p>
    </div>
  );
}

export function UrlBlock({
  label,
  value,
  onCopy,
}: {
  label: string;
  value: string;
  onCopy: () => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium uppercase text-muted-foreground">
          {label}
        </p>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" onClick={onCopy}>
              <Copy className="size-3.5" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Copy URL</TooltipContent>
        </Tooltip>
      </div>
      <div className="rounded-xl border bg-muted/20 px-3 py-2 font-mono text-xs">
        <p className="truncate">{value}</p>
      </div>
    </div>
  );
}

export function AllowedHosts({ hosts }: { hosts: Target["allowedHosts"] }) {
  return (
    <div className="space-y-2">
      <p className="text-xs font-medium uppercase text-muted-foreground">
        Allowed hosts
      </p>
      {hosts.length === 0 ? (
        <p className="rounded-xl border border-dashed px-3 py-4 text-center text-sm text-muted-foreground">
          No allowed hosts configured.
        </p>
      ) : (
        <div className="space-y-2">
          {hosts.map((host) => (
            <div
              key={host.id}
              className="flex min-w-0 items-center justify-between gap-3 rounded-xl border bg-muted/20 px-3 py-2"
            >
              <span className="min-w-0 truncate font-mono text-xs">
                {host.baseUrl}
              </span>
              {host.isPrimary && (
                <Badge variant="outline" className="shrink-0 text-xs">
                  Primary
                </Badge>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ReadinessItem({
  label,
  value,
}: {
  label: string;
  value: number;
}) {
  return (
    <div className="flex items-center justify-between rounded-xl border bg-muted/20 px-3 py-2">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-semibold">{value}</span>
    </div>
  );
}

export function EmptyScopes({ onCreate }: { onCreate: () => void }) {
  return (
    <div className="flex min-h-56 flex-col items-center justify-center gap-4 rounded-2xl border border-dashed bg-muted/10 p-6 text-center">
      <div className="rounded-2xl bg-muted p-3 text-muted-foreground">
        <Layers3 className="size-6" />
      </div>
      <div className="max-w-md space-y-1">
        <p className="font-medium">No scopes yet</p>
        <p className="text-sm text-muted-foreground">
          Create the first authorized boundary before any future scan workflow.
        </p>
      </div>
      <Button className={animations.buttonPress} onClick={onCreate}>
        <Plus className="size-4" />
        New scope
      </Button>
    </div>
  );
}

export function ActionPanel({
  icon,
  title,
  description,
  status,
  detail,
  actionLabel,
  busy,
  onAction,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  status: string;
  detail: string;
  actionLabel: string;
  busy: boolean;
  onAction: () => void;
}) {
  return (
    <section
      className={cn(
        "rounded-2xl border bg-background/70 p-5",
        animations.sectionEnter,
        animations.hoverLift,
      )}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="flex items-center gap-2 font-semibold tracking-tight">
            {icon}
            {title}
          </h2>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        <Badge variant="outline">{status}</Badge>
      </div>
      <div className="mt-4 space-y-4">
        <div className="rounded-xl border bg-muted/20 px-3 py-2 text-sm">
          <p className="truncate text-muted-foreground">{detail}</p>
        </div>
        <Button disabled={busy} onClick={onAction}>
          {busy ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Activity className="size-4" />
          )}
          {actionLabel}
        </Button>
      </div>
    </section>
  );
}
