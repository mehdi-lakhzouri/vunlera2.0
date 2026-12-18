"use client";

import { AlertCircle, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";

/** Password policy shared with the backend DTOs (min 8, upper/lower/number/special). */
export const PASSWORD_POLICY =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

export const PASSWORD_REQUIREMENTS = [
  { label: "8+ characters", test: (v: string) => v.length >= 8 },
  { label: "Uppercase", test: (v: string) => /[A-Z]/.test(v) },
  { label: "Lowercase", test: (v: string) => /[a-z]/.test(v) },
  { label: "Number", test: (v: string) => /\d/.test(v) },
  { label: "Special character", test: (v: string) => /[^A-Za-z0-9]/.test(v) },
];

/** Live strength meter + requirement checklist for a new password. */
export function PasswordStrength({ value }: { value: string }) {
  const met = PASSWORD_REQUIREMENTS.filter((r) => r.test(value));
  const percent = Math.round((met.length / PASSWORD_REQUIREMENTS.length) * 100);
  const label = percent >= 100 ? "Strong" : percent >= 60 ? "Good" : "Weak";
  const tone =
    percent >= 100
      ? "text-primary"
      : percent >= 60
        ? "text-foreground"
        : "text-destructive";

  return (
    <div className="rounded-3xl border bg-muted/25 p-3">
      <div className="mb-2 flex items-center justify-between gap-3">
        <Label className="text-xs text-muted-foreground">Password strength</Label>
        <span className={cn("text-xs font-medium", tone)}>
          {value ? label : "Not started"}
        </span>
      </div>
      <Progress value={percent} aria-label="Password strength" />
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {PASSWORD_REQUIREMENTS.map((r) => {
          const ok = r.test(value);
          return (
            <Badge
              key={r.label}
              variant={ok ? "secondary" : "outline"}
              className={cn("h-6 justify-start", ok && "text-primary")}
            >
              {ok ? (
                <CheckCircle2 className="size-3" />
              ) : (
                <AlertCircle className="size-3" />
              )}
              {r.label}
            </Badge>
          );
        })}
      </div>
    </div>
  );
}
