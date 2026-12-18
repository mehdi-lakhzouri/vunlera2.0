import type * as React from "react";

import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

/**
 * The section-identity system for the finding review workspace.
 *
 * Five families, each meaning something specific rather than being decoration:
 *   slate   — raw observations (scanner facts, HTTP evidence): facts, not judgement
 *   indigo  — the deterministic system's own conclusion (automated verdict)
 *   sky     — model-generated prose elaborating on that conclusion (LLM explanation);
 *             a lighter shade of the same "AI plane" family, signalling "related but
 *             less authoritative"
 *   teal    — the analyst's authoritative disposition, matching the existing
 *             `AnalystDecisionBadge` teal (doc 16 §8)
 *   neutral — utility panels that aren't themselves a judgement (verification plan)
 *
 * This is deliberately NOT applied to `AiVerdictBadge`: doc 16 §8 keeps that badge
 * colourless on purpose so a verdict value can never be misread as a severity, and a
 * test enforces it. The colors here mark WHICH SECTION something is, never WHAT A
 * VERDICT SAYS — `accent="indigo"` is the same whether the section holds a
 * TRUE_POSITIVE or a FALSE_POSITIVE.
 */
export type PanelAccent = "slate" | "indigo" | "sky" | "teal" | "neutral";

const ACCENT: Record<PanelAccent, { border: string; chip: string }> = {
  slate: {
    border: "border-l-slate-400/60 dark:border-l-slate-500/50",
    chip: "bg-slate-500/10 text-slate-600 dark:text-slate-400",
  },
  indigo: {
    border: "border-l-indigo-500/60",
    chip: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
  },
  sky: {
    border: "border-l-sky-500/60",
    chip: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  },
  teal: {
    border: "border-l-teal-600/60",
    chip: "bg-teal-500/10 text-teal-600 dark:text-teal-400",
  },
  neutral: {
    border: "border-l-transparent",
    chip: "bg-muted text-muted-foreground",
  },
};

export function PanelCard({
  accent,
  icon,
  title,
  description,
  action,
  footer,
  headingId,
  contentClassName,
  className,
  children,
}: {
  accent: PanelAccent;
  icon: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  footer?: React.ReactNode;
  /** id for the CardTitle, so callers can keep an accessible section landmark. */
  headingId?: string;
  contentClassName?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const { border, chip } = ACCENT[accent];

  return (
    <Card className={cn("border-l-4", border, className)}>
      <CardHeader>
        <CardTitle id={headingId} className="flex items-center gap-2">
          <span
            className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-xl",
              chip,
            )}
          >
            {icon}
          </span>
          {title}
        </CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
        {action ? <CardAction>{action}</CardAction> : null}
      </CardHeader>
      <CardContent className={contentClassName}>{children}</CardContent>
      {footer ? <CardFooter>{footer}</CardFooter> : null}
    </Card>
  );
}
