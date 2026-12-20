"use client";

import * as React from "react";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Gauge,
  Layers,
  ShieldAlert,
  ShieldCheck,
  Timer,
} from "lucide-react";

/**
 * Session-scoped dismissal key. sessionStorage (not localStorage) means the
 * "don't show again" choice lasts only for the current browser tab session and
 * resets on a fresh visit — exactly the requested behaviour.
 */
const DISMISS_KEY = "guardrails-intro-dismissed";

interface IntroPoint {
  icon: React.ReactNode;
  title: string;
  description: string;
}

const POINTS: IntroPoint[] = [
  {
    icon: <ShieldCheck className="size-4" aria-hidden="true" />,
    title: "Where a scan may run",
    description:
      "Each guardrail pins the permitted environments, compatible policy families, and whether a human approval is required before launch.",
  },
  {
    icon: <Gauge className="size-4" aria-hidden="true" />,
    title: "How hard it may push",
    description:
      "Default and maximum attack strength, alert thresholds, and the candidate cap that bounds how many requests get attacked.",
  },
  {
    icon: <Timer className="size-4" aria-hidden="true" />,
    title: "How long and how fast",
    description:
      "Scan and per-rule duration ceilings, thread counts, and the requests-per-second rate limit applied to the run.",
  },
  {
    icon: <Layers className="size-4" aria-hidden="true" />,
    title: "What surface is in play",
    description:
      "The exact HTTP methods, content types, and input vectors the scanner is allowed to touch — nothing outside the envelope.",
  },
];

/**
 * First-visit explainer for the Guardrails page. Opens automatically once per
 * session unless the user chose "don't show again" this session. Read-only,
 * informational only — dismissing it has no side effect on guardrail data.
 */
export function GuardrailIntroDialog() {
  const [open, setOpen] = React.useState(false);
  const [dontShowAgain, setDontShowAgain] = React.useState(false);

  React.useEffect(() => {
    // Runs after mount so it never blocks SSR/hydration.
    const dismissed =
      typeof window !== "undefined" &&
      window.sessionStorage.getItem(DISMISS_KEY) === "1";
    if (!dismissed) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setOpen(true);
    }
  }, []);

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next && dontShowAgain && typeof window !== "undefined") {
      window.sessionStorage.setItem(DISMISS_KEY, "1");
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <div className="flex items-start gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary ring-1 ring-border">
              <ShieldAlert className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <DialogTitle className="text-lg">
                Active Scan Guardrails
              </DialogTitle>
              <DialogDescription className="mt-1">
                Guardrails are the backend-enforced safety envelope that bounds
                every Active Scan launch. This page is read-only — here is what
                each one controls.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <ul className="space-y-3 py-1">
          {POINTS.map((point) => (
            <li key={point.title} className="flex items-start gap-3">
              <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                {point.icon}
              </span>
              <div className="min-w-0 space-y-0.5">
                <p className="text-sm font-medium">{point.title}</p>
                <p className="text-xs text-muted-foreground">
                  {point.description}
                </p>
              </div>
            </li>
          ))}
        </ul>

        <DialogFooter className="flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Checkbox
              id="guardrails-intro-dismiss"
              checked={dontShowAgain}
              onCheckedChange={(checked) => setDontShowAgain(checked === true)}
            />
            <Label
              htmlFor="guardrails-intro-dismiss"
              className="text-xs font-normal text-muted-foreground"
            >
              Don&apos;t show again this session
            </Label>
          </div>
          <DialogClose asChild>
            <Button size="sm" className="w-full sm:w-auto">
              Got it
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
