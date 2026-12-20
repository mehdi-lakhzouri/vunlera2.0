"use client";

import * as React from "react";

import { Info } from "lucide-react";

import type { AlertThreshold } from "@/lib/scanning/types";
import { ALERT_THRESHOLDS } from "@/lib/scans/passive-config";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export function InfoHelp({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);

  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={`About ${label}`}
          className="inline-flex size-5 shrink-0 items-center justify-center rounded-full border border-border/80 bg-muted/40 text-muted-foreground transition-colors hover:border-primary/50 hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setOpen(true);
          }}
        >
          <Info className="size-3.5" aria-hidden="true" />
        </button>
      </TooltipTrigger>
      <TooltipContent
        side="top"
        sideOffset={6}
        className="max-w-72 items-start text-left leading-relaxed"
      >
        <div className="space-y-1">
          <p className="font-semibold">{label}</p>
          <div className="text-background/80">{children}</div>
        </div>
      </TooltipContent>
    </Tooltip>
  );
}

export function HelpLabel({
  htmlFor,
  label,
  help,
  textClassName,
}: {
  htmlFor?: string;
  label: string;
  help: React.ReactNode;
  textClassName?: string;
}) {
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      {htmlFor ? (
        <Label htmlFor={htmlFor} className="min-w-0">
          {label}
        </Label>
      ) : (
        <span
          className={cn(
            "min-w-0 truncate text-sm leading-none font-medium",
            textClassName,
          )}
        >
          {label}
        </span>
      )}
      <InfoHelp label={label}>{help}</InfoHelp>
    </div>
  );
}

function fieldHelpText(
  help: string,
  bound?: { min: number; max: number },
  hint?: string,
) {
  return `${help}${
    bound
      ? ` Range ${bound.min.toLocaleString()}–${bound.max.toLocaleString()}.`
      : ""
  }${hint ? ` (${hint})` : ""}`;
}

export function ConfigSection({
  title,
  desc,
  children,
}: {
  title: string;
  desc: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3 rounded-2xl border bg-background p-4">
      <div>
        <HelpLabel
          label={title}
          help={desc}
          textClassName="text-sm font-semibold"
        />
        <p className="text-xs text-muted-foreground">{desc}</p>
      </div>
      <Separator />
      {children}
    </section>
  );
}

export function NumberField({
  id,
  meta,
  value,
  bound,
  error,
  hint,
  onChange,
}: {
  id: string;
  meta: { label: string; help: string; unit?: string };
  value: number;
  bound?: { min: number; max: number };
  error?: string;
  hint?: string;
  onChange: (value: number) => void;
}) {
  const description = fieldHelpText(meta.help, bound, hint);

  return (
    <div className="space-y-1.5" data-invalid={Boolean(error)}>
      <div className="flex items-center justify-between gap-2">
        <HelpLabel htmlFor={id} label={meta.label} help={description} />
        {meta.unit && (
          <Badge variant="outline" className="shrink-0 text-[10px]">
            {meta.unit}
          </Badge>
        )}
      </div>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={bound?.min}
        max={bound?.max}
        step={1}
        value={Number.isFinite(value) ? value : ""}
        aria-invalid={Boolean(error)}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <p className="text-[11px] text-muted-foreground">{description}</p>
      {error && <p className="text-[11px] text-destructive">{error}</p>}
    </div>
  );
}

export function ToggleField({
  meta,
  checked,
  onChange,
}: {
  meta: { label: string; help: string };
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-lg border bg-background px-3 py-2.5">
      <div className="min-w-0">
        <HelpLabel
          label={meta.label}
          help={meta.help}
          textClassName="text-sm font-medium"
        />
        <p className="text-[11px] text-muted-foreground">{meta.help}</p>
      </div>
      <Switch
        checked={checked}
        onCheckedChange={onChange}
        className="mt-0.5 cursor-pointer"
        aria-label={meta.label}
      />
    </div>
  );
}

export function ThresholdField({
  id,
  label,
  help,
  value,
  onChange,
}: {
  id: string;
  label: string;
  help: string;
  value: AlertThreshold;
  onChange: (value: AlertThreshold) => void;
}) {
  return (
    <div className="space-y-1.5">
      <HelpLabel htmlFor={id} label={label} help={help} />
      <ThresholdSelect id={id} value={value} onChange={onChange} />
      <p className="text-[11px] text-muted-foreground">{help}</p>
    </div>
  );
}

export function ThresholdSelect({
  id,
  value,
  onChange,
  ariaLabel,
  compact,
}: {
  id?: string;
  value: AlertThreshold;
  onChange: (value: AlertThreshold) => void;
  ariaLabel?: string;
  compact?: boolean;
}) {
  return (
    <select
      id={id}
      value={value}
      aria-label={ariaLabel}
      onChange={(event) => onChange(event.target.value as AlertThreshold)}
      className={cn(
        "cursor-pointer rounded-md border border-input bg-background px-2 text-sm shadow-xs transition-colors hover:border-primary/40 hover:bg-muted/30 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
        compact ? "h-8 w-[92px] text-xs" : "h-9 w-full",
      )}
    >
      {ALERT_THRESHOLDS.map((threshold) => (
        <option key={threshold} value={threshold}>
          {threshold}
        </option>
      ))}
    </select>
  );
}

export function BrowserSelect({
  id,
  value,
  options,
  onChange,
}: {
  id?: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  return (
    <select
      id={id}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="h-9 w-full cursor-pointer rounded-md border border-input bg-background px-2 text-sm shadow-xs transition-colors hover:border-primary/40 hover:bg-muted/30 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      {options.map((browser) => (
        <option key={browser} value={browser}>
          {browser}
        </option>
      ))}
    </select>
  );
}

export function PreviewStat({
  label,
  value,
}: {
  label: string;
  value: string | number;
}) {
  return (
    <div className="rounded-lg border bg-background px-3 py-2">
      <p className="truncate text-[11px] text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-sm font-semibold tabular-nums">{value}</p>
    </div>
  );
}
