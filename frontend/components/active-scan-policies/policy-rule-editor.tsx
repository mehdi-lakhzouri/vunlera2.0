"use client";

import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type {
  ActiveScanAlertThreshold,
  ActiveScanAttackStrength,
  ActiveScanPolicyRule,
  ActiveScanPolicyVersion,
  UpdateActiveScanPolicyDraftRequest,
} from "@/lib/api/types";
import {
  CircleOff,
  Loader2,
  Save,
  Search,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { cn } from "@/lib/utils";

const STRENGTHS: ActiveScanAttackStrength[] = ["LOW", "MEDIUM", "HIGH"];
const THRESHOLDS: ActiveScanAlertThreshold[] = ["OFF", "LOW", "MEDIUM", "HIGH"];

export function PolicyRuleEditor({
  version,
  busy,
  onSave,
  onPublish,
}: {
  version: ActiveScanPolicyVersion;
  busy: boolean;
  onSave: (body: UpdateActiveScanPolicyDraftRequest) => Promise<void>;
  onPublish: () => Promise<void>;
}) {
  const [rules, setRules] = React.useState(() =>
    version.rules.map(normalizeRuleState),
  );
  const [defaultStrength, setDefaultStrength] = React.useState(
    version.defaultAttackStrength,
  );
  const [defaultThreshold, setDefaultThreshold] = React.useState(
    version.defaultAlertThreshold,
  );
  const [search, setSearch] = React.useState("");

  const filtered = React.useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return rules;
    return rules.filter((rule) =>
      [rule.id, rule.name, rule.category].some((value) =>
        value.toLowerCase().includes(query),
      ),
    );
  }, [rules, search]);
  const enabledCount = rules.filter(isRuleRunnable).length;
  const disabledCount = rules.length - enabledCount;

  function updateRule(id: string, changes: Partial<ActiveScanPolicyRule>) {
    setRules((current) =>
      current.map((rule) => (rule.id === id ? { ...rule, ...changes } : rule)),
    );
  }

  async function save() {
    await onSave({
      defaultAttackStrength: defaultStrength,
      defaultAlertThreshold: defaultThreshold,
      ruleOverrides: rules.map((rule) => ({
        id: rule.id,
        enabled: rule.enabled,
        attackStrength: rule.attackStrength,
        alertThreshold: rule.alertThreshold,
      })),
    });
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-4 rounded-2xl border bg-muted/15 p-4 sm:grid-cols-2">
        <SettingSelect
          label="Default strength"
          value={defaultStrength}
          values={STRENGTHS}
          onChange={setDefaultStrength}
        />
        <SettingSelect
          label="Default threshold"
          value={defaultThreshold}
          values={THRESHOLDS}
          onChange={setDefaultThreshold}
        />
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground sm:col-span-2">
          <Badge
            variant="outline"
            className="border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-300"
          >
            <ShieldCheck className="size-3" /> {enabledCount} runnable
          </Badge>
          <Badge variant="outline">
            <CircleOff className="size-3" /> {disabledCount} off
          </Badge>
          <span>
            Threshold OFF disables a rule. INSANE strength is blocked.
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative min-w-64 flex-1">
          <Search className="text-muted-foreground absolute left-3 top-1/2 size-4 -translate-y-1/2" />
          <Input
            className="pl-9"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search rule ID, name, or category"
          />
        </div>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void save()}
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Save className="size-4" />
            )}
            Save draft
          </Button>
          <Button
            size="sm"
            disabled={busy || enabledCount === 0}
            onClick={() => void onPublish()}
          >
            <Upload className="size-4" /> Publish
          </Button>
        </div>
      </div>

      <div className="max-h-[52vh] space-y-3 overflow-y-auto pr-1">
        {filtered.map((rule) => {
          const runnable = isRuleRunnable(rule);
          return (
            <div
              key={rule.id}
              className={cn(
                "rounded-2xl border p-4 transition-colors",
                runnable
                  ? "border-primary/20 bg-primary/[0.025]"
                  : "bg-muted/10",
              )}
            >
              <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3">
                <Checkbox
                  aria-label={`Enable ${rule.name}`}
                  className="mt-0.5 size-5"
                  checked={runnable}
                  onCheckedChange={(checked) => {
                    const enabled = checked === true;
                    updateRule(rule.id, {
                      enabled,
                      alertThreshold: enabled
                        ? activationThreshold(
                            rule.alertThreshold,
                            defaultThreshold,
                          )
                        : "OFF",
                    });
                  }}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="break-words font-medium leading-5">
                        {rule.name}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2">
                        <Badge
                          variant="outline"
                          className="font-mono text-[10px]"
                        >
                          {rule.id}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          {rule.category || "Uncategorized"}
                        </span>
                      </div>
                    </div>
                    <Badge
                      variant="outline"
                      className={cn(
                        "shrink-0 text-[10px]",
                        runnable
                          ? "border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-300"
                          : "text-muted-foreground",
                      )}
                    >
                      {runnable ? "Will run" : "Off"}
                    </Badge>
                  </div>
                  <div className="mt-4 grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,11rem),1fr))]">
                    <CompactSelect
                      label="Strength"
                      value={rule.attackStrength}
                      values={STRENGTHS}
                      disabled={!rule.enabled}
                      onChange={(attackStrength) =>
                        updateRule(rule.id, { attackStrength })
                      }
                    />
                    <CompactSelect
                      label="Threshold · OFF disables"
                      value={rule.alertThreshold}
                      values={THRESHOLDS}
                      disabled={false}
                      onChange={(alertThreshold) =>
                        updateRule(rule.id, {
                          alertThreshold,
                          enabled: alertThreshold !== "OFF",
                        })
                      }
                    />
                  </div>
                </div>
              </div>
            </div>
          );
        })}
        {filtered.length === 0 && (
          <div className="text-muted-foreground py-8 text-center text-sm">
            No scanner rules match this filter.
          </div>
        )}
      </div>
    </div>
  );
}

function SettingSelect<T extends string>({
  label,
  value,
  values,
  onChange,
}: {
  label: string;
  value: T;
  values: T[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <Select value={value} onValueChange={(next) => onChange(next as T)}>
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {values.map((item) => (
            <SelectItem key={item} value={item}>
              {item}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function CompactSelect<T extends string>({
  label,
  value,
  values,
  disabled,
  onChange,
}: {
  label: string;
  value: T;
  values: T[];
  disabled: boolean;
  onChange: (value: T) => void;
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <span className="block text-xs font-medium text-muted-foreground">
        {label}
      </span>
      <Select
        value={value}
        disabled={disabled}
        onValueChange={(next) => onChange(next as T)}
      >
        <SelectTrigger size="sm" className="w-full min-w-0">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {values.map((item) => (
            <SelectItem key={item} value={item}>
              {item}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function isRuleRunnable(rule: ActiveScanPolicyRule) {
  return rule.enabled && rule.alertThreshold !== "OFF";
}

function normalizeRuleState(rule: ActiveScanPolicyRule): ActiveScanPolicyRule {
  return isRuleRunnable(rule) ? rule : { ...rule, enabled: false };
}

function activationThreshold(
  current: ActiveScanAlertThreshold,
  fallback: ActiveScanAlertThreshold,
): ActiveScanAlertThreshold {
  if (current !== "OFF") return current;
  return fallback === "OFF" ? "MEDIUM" : fallback;
}
