"use client";

import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

const LEVELS = [
  { min: 20, label: "Very strong", percent: 100, tone: "text-primary" },
  { min: 16, label: "Strong", percent: 80, tone: "text-primary" },
  { min: 12, label: "Good", percent: 55, tone: "text-foreground" },
  { min: 1, label: "Too short", percent: 20, tone: "text-destructive" },
  { min: 0, label: "Not started", percent: 0, tone: "text-muted-foreground" },
] as const;

/**
 * Length is what the API asks for: 12 characters or more, and no password known
 * from a data breach. It does not impose digits or symbols.
 */
export function PasswordStrength({ value }: { value: string }) {
  const varied = new Set(value).size >= 6;
  const level =
    value.length >= 12 && !varied
      ? { label: "Too repetitive", percent: 20, tone: "text-destructive" }
      : LEVELS.find(({ min }) => value.length >= min)!;

  return (
    <div className="rounded-3xl border bg-muted/25 p-3">
      <div className="mb-2 flex items-center justify-between gap-3 text-xs">
        <span className="font-medium text-muted-foreground">
          Password strength
        </span>
        <span aria-live="polite" className={cn("font-medium", level.tone)}>
          {level.label}
        </span>
      </div>
      <Progress value={level.percent} aria-label="Password strength" />
      <p className="mt-2 text-xs text-muted-foreground">
        12 to 128 characters. A few unrelated words work well. Passwords known
        from a data breach are refused.
      </p>
    </div>
  );
}
