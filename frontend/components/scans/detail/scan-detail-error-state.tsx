"use client";

import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/shared/error-state";
import { ArrowLeft, ScanLine } from "lucide-react";
import { ApiError } from "@/lib/api/errors";

/**
 * Load-failure surface for the scan workspace. Distinguishes the three cases
 * the API can actually produce: missing execution (404), access denied (403)
 * and transient/back-end errors (retryable).
 */
export function ScanDetailErrorState({
  error,
  onBack,
  onRetry,
}: {
  error: unknown;
  onBack: () => void;
  onRetry: () => void;
}) {
  const status = error instanceof ApiError ? error.status : null;

  if (status === 404) {
    return (
      <div className="flex min-h-80 items-center justify-center">
        <div className="flex flex-col items-center gap-4 text-center">
          <div className="flex size-12 items-center justify-center rounded-full bg-muted">
            <ScanLine className="size-6 text-muted-foreground" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <p className="font-medium">Scan not found</p>
            <p className="max-w-xs text-sm text-muted-foreground">
              This execution does not exist or was removed.
            </p>
          </div>
          <Button variant="outline" onClick={onBack}>
            <ArrowLeft className="size-4" />
            Back to scans
          </Button>
        </div>
      </div>
    );
  }

  if (status === 403) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 py-8">
        <ErrorState
          type="unauthorized"
          details={error instanceof ApiError ? error.message : undefined}
        />
        <Button variant="outline" onClick={onBack}>
          <ArrowLeft className="size-4" />
          Back to scans
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4 py-8">
      <ErrorState
        type="scan_failed"
        details={
          error instanceof ApiError
            ? error.message
            : "The scan could not be loaded. The backend may be unavailable."
        }
        onRetry={onRetry}
      />
      <Button variant="outline" onClick={onBack}>
        <ArrowLeft className="size-4" />
        Back to scans
      </Button>
    </div>
  );
}
