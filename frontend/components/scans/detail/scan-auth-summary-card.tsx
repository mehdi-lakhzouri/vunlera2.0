"use client";

import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import type { AuthenticatedScanReadModel } from "@/lib/scanning/types";

export function ScanAuthSummaryCard({
  auth,
}: {
  auth: AuthenticatedScanReadModel | null | undefined;
}) {
  const proof = objectOf(auth?.proof);
  const coverage = coverageOf(auth?.coverage);
  const verificationUrl = stringOf(proof.verificationUrl);
  const identity = stringOf(proof.zapUserName) ?? auth?.zapUserId ?? null;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className="text-base">Authentication</CardTitle>
            <CardDescription>
              Runtime proof and coverage comparison for this execution.
            </CardDescription>
          </div>
          <Badge
            variant="outline"
            className={
              auth?.authProven
                ? "border-green-500/30 bg-green-500/10 text-green-600"
                : auth?.profileAttached
                  ? "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                  : "bg-muted text-muted-foreground"
            }
          >
            {auth?.authProven
              ? "AUTHENTICATED"
              : auth?.profileAttached
                ? "UNPROVEN"
                : "ANONYMOUS"}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <Row
          label="Selected profile"
          value={
            auth?.profile
              ? `${auth.profile.name} r${auth.profile.revision}`
              : "None"
          }
        />
        <Row label="Verification status" value={auth?.authProven ? "Proven" : auth?.profileAttached ? "Not proven" : "Not required"} />
        <Row label="Identity" value={identity ?? "Not reported"} />
        <Row label="Verification URL" value={verificationUrl ?? "Not reported"} mono />
        <Separator />
        <div className="grid gap-2 sm:grid-cols-3">
          <Metric
            label="Authenticated URLs"
            value={coverage?.authenticatedCount}
          />
          <Metric label="Anonymous URLs" value={coverage?.baselineCount} />
          <Metric label="Protected routes" value={coverage?.protectedCount} />
        </div>
        {coverage?.samples.length ? (
          <div className="space-y-2">
            <p className="text-xs font-medium">Protected samples</p>
            <div className="flex flex-wrap gap-1.5">
              {coverage.samples.map((sample) => (
                <Badge
                  key={sample}
                  variant="outline"
                  className="max-w-full truncate font-mono text-[10px]"
                >
                  {sample}
                </Badge>
              ))}
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function Row({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
      <span
        className={`min-w-0 truncate text-right font-medium ${
          mono ? "font-mono text-xs" : ""
        }`}
        title={value}
      >
        {value}
      </span>
    </div>
  );
}

function Metric({
  label,
  value,
}: {
  label: string;
  value: number | null | undefined;
}) {
  return (
    <div className="rounded-xl border bg-muted/20 p-3">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums">
        {typeof value === "number" ? value : "—"}
      </p>
    </div>
  );
}

function coverageOf(value: unknown) {
  const coverage = objectOf(value);
  const baseline = objectOf(coverage.baseline);
  const authenticated = objectOf(coverage.authenticated);
  const delta = objectOf(coverage.delta);
  return {
    authenticatedCount: numberOf(authenticated.uniqueInScopeUrlCount),
    baselineCount: numberOf(baseline.uniqueInScopeUrlCount),
    protectedCount: numberOf(delta.authenticatedOnlyCount),
    samples: stringArrayOf(delta.authenticatedOnlyUrlSamples),
  };
}

function objectOf(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function stringOf(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function numberOf(value: unknown): number | null {
  return typeof value === "number" ? value : null;
}

function stringArrayOf(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}
