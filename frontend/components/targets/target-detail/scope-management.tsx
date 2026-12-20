"use client";

import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CircleDot,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";

import { lastValidationRun } from "@/lib/sample-data";
import type {
  Scope,
  ScopeMatchType,
  ScopeRuleType,
  ValidationFinding,
} from "@/lib/scanning/types";
import { cn } from "@/lib/utils";
import { animations } from "@/lib/ui/animations";
import { PendingAction } from "@/components/scanning/pending-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import {
  MATCH_TYPES,
  SCOPE_STATUS_BADGE,
  VALIDATION_BADGE,
  formatDate,
  validationProgress,
} from "./utils";

export function ScopePanel({ scope }: { scope: Scope }) {
  const [findingsOpen, setFindingsOpen] = React.useState(false);
  const readOnly = scope.status === "ARCHIVED";
  const includes = scope.rules.filter((rule) => rule.type === "INCLUDE");
  const excludes = scope.rules.filter((rule) => rule.type === "EXCLUDE");
  const findings = lastValidationRun(scope.id)?.findings ?? [];

  return (
    <section
      className={cn(
        "overflow-hidden rounded-2xl border bg-background/70",
        animations.sectionEnter,
      )}
    >
      <div className="border-b bg-muted/20 p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="truncate font-semibold">{scope.name}</h3>
              <Badge
                variant="outline"
                className={cn("text-xs", SCOPE_STATUS_BADGE[scope.status])}
              >
                {scope.status}
              </Badge>
              <Badge
                variant="outline"
                className={cn(
                  "text-xs",
                  scope.lastValidationStatus
                    ? VALIDATION_BADGE[scope.lastValidationStatus]
                    : "bg-muted text-muted-foreground",
                )}
              >
                {scope.lastValidationStatus ?? "NOT VALIDATED"}
              </Badge>
            </div>
            {scope.description && (
              <p className="max-w-3xl text-sm text-muted-foreground">
                {scope.description}
              </p>
            )}
            <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
              <span>{includes.length} include rules</span>
              <span>/</span>
              <span>{excludes.length} exclude rules</span>
              <span>/</span>
              <span>Validated: {formatDate(scope.lastValidatedAt)}</span>
            </div>
          </div>
          {!readOnly && (
            <div className="flex flex-wrap items-center gap-2">
              <PendingAction variant="outline" size="sm">
                <ShieldCheck className="size-4" />
                Validate
              </PendingAction>
              <PendingAction size="sm">
                <CheckCircle2 className="size-4" />
                Activate
              </PendingAction>
              <PendingAction variant="ghost" size="sm">
                Archive
              </PendingAction>
            </div>
          )}
        </div>
      </div>

      <div className="space-y-4 p-5">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
            <span>Validation readiness</span>
            <span>{validationProgress(scope)}%</span>
          </div>
          <Progress
            value={validationProgress(scope)}
            aria-label="Validation progress"
            className={cn(
              animations.progressTransition,
              scope.lastValidationStatus === "PASSED" &&
                "[&_[data-slot=progress-indicator]]:bg-emerald-500",
              scope.lastValidationStatus === "WARNING" &&
                "[&_[data-slot=progress-indicator]]:bg-amber-500",
              scope.lastValidationStatus === "FAILED" &&
                "[&_[data-slot=progress-indicator]]:bg-rose-500",
            )}
          />
        </div>
        <div className="grid gap-3 xl:grid-cols-2">
          <RuleGroup
            title="Include rules"
            tone="include"
            empty="No include rules."
            rules={includes}
            readOnly={readOnly}
          />
          <RuleGroup
            title="Exclude rules"
            tone="exclude"
            empty="No exclude rules."
            rules={excludes}
            readOnly={readOnly}
          />
        </div>
        {!readOnly && (
          <>
            <Separator />
            <AddRuleForm />
          </>
        )}
        {findings.length > 0 && (
          <div className="rounded-xl border border-yellow-500/20 bg-yellow-500/5 p-3.5 flex items-center justify-between gap-4">
            <div className="flex items-start gap-2.5 text-sm text-yellow-700 dark:text-yellow-500">
              <AlertTriangle className="size-4 shrink-0 mt-0.5 text-yellow-600" />
              <div className="space-y-0.5">
                <p className="font-semibold text-yellow-800 dark:text-yellow-600">
                  Validation Issues Discovered
                </p>
                <p className="text-xs opacity-90 text-yellow-700 dark:text-yellow-500/80">
                  Scope validation returned {findings.length} warning(s) or
                  error(s) that need review.
                </p>
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="border-yellow-500/30 text-yellow-700 hover:bg-yellow-500/10 dark:text-yellow-500 shrink-0"
              onClick={() => setFindingsOpen(true)}
            >
              View Report
            </Button>
          </div>
        )}
      </div>

      <Dialog open={findingsOpen} onOpenChange={setFindingsOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldAlert className="size-5 text-yellow-500" />
              Scope Validation Report
            </DialogTitle>
            <DialogDescription>
              The validation run for {scope.name} returned {findings.length}{" "}
              issue(s) that need resolution.
            </DialogDescription>
          </DialogHeader>
          <ScrollArea className="max-h-96 pr-2">
            <div className="space-y-2 py-2">
              {findings.map((finding, index) => (
                <FindingRow key={index} finding={finding} />
              ))}
            </div>
          </ScrollArea>
          <DialogFooter>
            <Button onClick={() => setFindingsOpen(false)}>Close Report</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function RuleGroup({
  title,
  tone,
  empty,
  rules,
  readOnly,
}: {
  title: string;
  tone: "include" | "exclude";
  empty: string;
  rules: Scope["rules"];
  readOnly: boolean;
}) {
  return (
    <div className="space-y-2 rounded-xl border bg-muted/20 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">{title}</p>
        <Badge variant="outline" className="text-xs">
          {rules.length}
        </Badge>
      </div>
      {rules.length === 0 ? (
        <p className="rounded-xl border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
          {empty}
        </p>
      ) : (
        <ScrollArea
          className={cn("pr-2", rules.length > 5 ? "h-60" : "h-auto")}
        >
          <div className="space-y-2">
            {rules.map((rule) => (
              <div
                key={rule.id}
                className={cn(
                  "flex min-w-0 items-center gap-2 rounded-xl border bg-background px-3 py-2",
                  animations.colorTransition,
                  tone === "include"
                    ? "hover:border-green-600/30"
                    : "hover:border-red-600/30",
                )}
              >
                <CircleDot
                  className={cn(
                    "size-3.5 shrink-0",
                    tone === "include" ? "text-green-600" : "text-red-600",
                  )}
                />
                <span className="w-24 shrink-0 text-xs uppercase text-muted-foreground">
                  {rule.matchType}
                </span>
                <span className="min-w-0 flex-1 truncate font-mono text-xs">
                  {rule.normalizedPattern}
                </span>
                {!readOnly && (
                  <PendingAction
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove the rule ${rule.normalizedPattern}`}
                  >
                    <Trash2 className="size-3.5 text-muted-foreground" />
                  </PendingAction>
                )}
              </div>
            ))}
          </div>
        </ScrollArea>
      )}
    </div>
  );
}

function FindingRow({ finding }: { finding: ValidationFinding }) {
  const icon =
    finding.severity === "ERROR" ? (
      <XCircle className="size-4 text-red-500" />
    ) : finding.severity === "WARNING" ? (
      <AlertTriangle className="size-4 text-yellow-500" />
    ) : (
      <CheckCircle2 className="size-4 text-green-500" />
    );
  return (
    <div className="flex items-start gap-2 rounded-xl border bg-muted/20 px-3 py-2 text-sm">
      <div className="mt-0.5 shrink-0">{icon}</div>
      <div className="min-w-0">
        <p className="font-medium">{finding.message}</p>
        <p className="truncate font-mono text-xs text-muted-foreground">
          {finding.code}
        </p>
      </div>
    </div>
  );
}

function AddRuleForm() {
  const [type, setType] = React.useState<ScopeRuleType>("INCLUDE");
  const [matchType, setMatchType] = React.useState<ScopeMatchType>("PREFIX");
  const [pattern, setPattern] = React.useState("");
  return (
    <div className="grid gap-3 lg:grid-cols-[140px_160px_minmax(0,1fr)_auto]">
      <div className="space-y-1.5">
        <Label>Rule type</Label>
        <Select
          value={type}
          onValueChange={(value) => setType(value as ScopeRuleType)}
        >
          <SelectTrigger aria-label="Rule type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="INCLUDE">INCLUDE</SelectItem>
            <SelectItem value="EXCLUDE">EXCLUDE</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label>Match</Label>
        <Select
          value={matchType}
          onValueChange={(value) => setMatchType(value as ScopeMatchType)}
        >
          <SelectTrigger aria-label="Match">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {MATCH_TYPES.map((match) => (
              <SelectItem key={match} value={match}>
                {match}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label>Pattern</Label>
        <Input
          className="font-mono text-xs"
          value={pattern}
          onChange={(event) => setPattern(event.target.value)}
          placeholder="http://juice-shop:3000/ or /admin"
        />
      </div>
      <div className="flex items-end">
        <PendingAction>
          <Plus className="size-4" />
          Add rule
        </PendingAction>
      </div>
    </div>
  );
}

export function CreateScopeDialog({
  open,
  onOpenChange,
  primaryHostUrl,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  primaryHostUrl: string;
}) {
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New scope</DialogTitle>
          <DialogDescription>
            {primaryHostUrl
              ? `Starts with an INCLUDE rule for ${primaryHostUrl}/.`
              : "Define a scan boundary and add include/exclude rules after creating."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Name</Label>
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Public web scope"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Description</Label>
            <Textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={3}
              placeholder="Routes and boundaries covered by this scope."
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <PendingAction>Create scope</PendingAction>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
