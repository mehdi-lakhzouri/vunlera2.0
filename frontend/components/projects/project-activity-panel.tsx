"use client";

import * as React from "react";
import { Activity } from "lucide-react";

import { ApiError } from "@/lib/api/client";
import { projectsApi } from "@/lib/api/endpoints";
import type { ProjectActivity } from "@/lib/api/types";
import { humanizeActionCode } from "@/lib/projects/ui";
import { formatRelativeTime } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";

function detailFromMetadata(a: ProjectActivity): string | null {
  const m = a.metadata as Record<string, unknown> | null;
  if (!m) return null;
  if (typeof m.from === "string" && typeof m.to === "string") {
    return `${String(m.from).toLowerCase()} → ${String(m.to).toLowerCase()}`;
  }
  if (typeof m.role === "string") return String(m.role).toLowerCase();
  return null;
}

export function ProjectActivityPanel({ projectId }: { projectId: string }) {
  const [items, setItems] = React.useState<ProjectActivity[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const { data } = await projectsApi.activity(projectId, { limit: 50 });
      setItems(data);
    } catch (e) {
      setError(true);
      if (e instanceof ApiError && e.status !== 403) {
        // 403 is expected for removed members; surface only real errors.
      }
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  if (loading) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-12 w-full rounded-xl" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed py-12 text-center">
        <p className="text-sm text-muted-foreground">Could not load activity.</p>
        <Button variant="outline" size="sm" onClick={() => void load()}>
          Retry
        </Button>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed py-12 text-center">
        <Activity className="size-6 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">No activity yet.</p>
      </div>
    );
  }

  return (
    <ol className="relative space-y-4 border-l pl-6">
      {items.map((a, i) => {
        const detail = detailFromMetadata(a);
        return (
          <li key={`${a.createdAt}-${a.action}-${i}`} className="relative">
            <span className="absolute -left-[27px] top-1 size-3 rounded-full border-2 border-background bg-primary" />
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-sm font-medium">{humanizeActionCode(a.action)}</span>
              {detail && (
                <span className="text-xs text-muted-foreground">({detail})</span>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              by {a.actor.displayName} · {formatRelativeTime(a.createdAt)}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
