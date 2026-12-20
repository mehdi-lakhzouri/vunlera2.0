import * as React from "react";
import { AlertTriangle, Bug, Info } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import type { FindingRisk } from "@/lib/scanning/types";

export const RISKS: FindingRisk[] = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFO"];

const RISK_STAT_META: Record<
  FindingRisk,
  { description: string; icon: React.ReactNode }
> = {
  CRITICAL: {
    description: "Critical risk",
    icon: <AlertTriangle className="size-4" />,
  },
  HIGH: {
    description: "High risk",
    icon: <AlertTriangle className="size-4" />,
  },
  MEDIUM: {
    description: "Medium risk",
    icon: <AlertTriangle className="size-4" />,
  },
  LOW: {
    description: "Low risk",
    icon: <Bug className="size-4" />,
  },
  INFO: {
    description: "Informational",
    icon: <Info className="size-4" />,
  },
};

export function FindingsSummaryCards({
  counts,
}: {
  counts: Record<FindingRisk, number>;
}) {
  return (
    <div className="enter-up grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
      {RISKS.map((item) => (
        <MetricCard
          key={item}
          title={item}
          value={counts[item]}
          description={RISK_STAT_META[item].description}
          icon={RISK_STAT_META[item].icon}
        />
      ))}
    </div>
  );
}

function MetricCard({
  title,
  value,
  description,
  icon,
}: {
  title: string;
  value: number;
  description: string;
  icon: React.ReactNode;
}) {
  return (
    <Card>
      <CardContent className="flex items-center justify-between gap-4 p-4">
        <div>
          <p className="text-xs font-medium text-muted-foreground">{title}</p>
          <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
            {value}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{description}</p>
        </div>
        <span className="flex size-10 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          {icon}
        </span>
      </CardContent>
    </Card>
  );
}
