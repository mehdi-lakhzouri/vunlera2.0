/**
 * Terminal tour state, persisted per user so it survives across sessions.
 * "Active" is intentionally never persisted here — see tour-context.tsx.
 */
export type TourStoredStatus = "skipped" | "completed";

interface StoredTourRecord {
  status: TourStoredStatus;
  updatedAt: string;
}

const KEY_PREFIX = "product-tour-status";

function tourStorageKey(userId: string): string {
  return `${KEY_PREFIX}:${userId}`;
}

function isStoredStatus(value: unknown): value is TourStoredStatus {
  return value === "skipped" || value === "completed";
}

/** Absence of a record means "never offered" — not the same as skipped. */
export function readTourStatus(userId: string): TourStoredStatus | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(tourStorageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredTourRecord>;
    return isStoredStatus(parsed.status) ? parsed.status : null;
  } catch {
    return null;
  }
}

export function writeTourStatus(
  userId: string,
  status: TourStoredStatus,
): void {
  if (typeof window === "undefined") return;
  try {
    const record: StoredTourRecord = {
      status,
      updatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(tourStorageKey(userId), JSON.stringify(record));
  } catch {
    // Storage unavailable (private browsing, quota) — the tour simply
    // re-offers next time. Not worth surfacing to the user.
  }
}
