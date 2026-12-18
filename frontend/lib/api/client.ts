import type {
  ErrorEnvelope,
  PaginationMeta,
  SuccessEnvelope,
} from "./types";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";

/** Error carrying the backend's stable error code so the UI can react to it. */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
    readonly details: { field: string; message: string }[] | null = null,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

// ─── In-memory access token (never persisted to localStorage) ────────────────
let accessToken: string | null = null;
export function setAccessToken(token: string | null): void {
  accessToken = token;
}
export function getAccessToken(): string | null {
  return accessToken;
}

export interface ApiResult<T> {
  data: T;
  pagination?: PaginationMeta;
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  /** Multipart upload (FormData). When set, body is sent as-is, no JSON header. */
  formData?: FormData;
  /** Internal: prevents infinite refresh recursion. */
  _retry?: boolean;
  /** Skip the automatic 401 -> refresh -> retry dance (used by auth calls). */
  skipRefresh?: boolean;
}

async function rawRequest<T>(
  path: string,
  options: RequestOptions,
): Promise<ApiResult<T>> {
  const headers: Record<string, string> = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  let body: BodyInit | undefined;
  if (options.formData) {
    body = options.formData;
  } else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }

  const res = await fetch(`${API_URL}${path}`, {
    method: options.method ?? "GET",
    headers,
    body,
    credentials: "include", // send/receive the HTTP-only refresh cookie
  });

  const json: unknown = await res.json().catch(() => null);

  if (!res.ok || !json || (json as { success?: boolean }).success === false) {
    const err = json as ErrorEnvelope | null;
    throw new ApiError(
      err?.error?.code ?? "INTERNAL_SERVER_ERROR",
      err?.error?.message ?? `Request failed (${res.status})`,
      res.status,
      err?.error?.details ?? null,
    );
  }

  const ok = json as SuccessEnvelope<T>;
  return { data: ok.data, pagination: ok.pagination };
}

// Single-flight: the backend rotates the refresh token on every call, so
// concurrent 401s must share ONE /auth/refresh request instead of racing
// each other with the same (about-to-be-rotated) cookie.
let refreshInFlight: Promise<string> | null = null;

/** Refreshes the access token from the HTTP-only refresh cookie. */
export function refreshAccessToken(): Promise<string> {
  refreshInFlight ??= rawRequest<{ accessToken: string }>("/auth/refresh", {
    method: "POST",
    skipRefresh: true,
  })
    .then(({ data }) => {
      setAccessToken(data.accessToken);
      return data.accessToken;
    })
    .finally(() => {
      refreshInFlight = null;
    });
  return refreshInFlight;
}

/**
 * Primary API helper. On a 401 it attempts a single token refresh and retries,
 * so short-lived access tokens are transparently renewed via the refresh cookie.
 */
export async function api<T>(
  path: string,
  options: RequestOptions = {},
): Promise<ApiResult<T>> {
  try {
    return await rawRequest<T>(path, options);
  } catch (error) {
    if (
      error instanceof ApiError &&
      error.status === 401 &&
      !options._retry &&
      !options.skipRefresh
    ) {
      try {
        await refreshAccessToken();
      } catch {
        throw error; // refresh failed -> surface the original 401
      }
      return rawRequest<T>(path, { ...options, _retry: true });
    }
    throw error;
  }
}

// ─── Binary downloads ───────────────────────────────────────────────────────

export interface ApiBlobResult {
  blob: Blob;
  /** From Content-Disposition, or null when the server did not name it. */
  filename: string | null;
  contentType: string | null;
}

/**
 * Reads the filename out of a Content-Disposition header.
 *
 * Prefers the RFC 5987 `filename*=UTF-8''…` form, which is the one that
 * survives non-ASCII project names, and falls back to the quoted ASCII form.
 */
export function parseContentDispositionFilename(
  header: string | null,
): string | null {
  if (!header) return null;

  const extended = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (extended) {
    try {
      return decodeURIComponent(extended[1]);
    } catch {
      // A malformed encoding must not lose the download; fall through.
    }
  }

  const quoted = /filename="([^"]+)"/i.exec(header);
  if (quoted) return quoted[1];

  const bare = /filename=([^;]+)/i.exec(header);
  return bare ? bare[1].trim() : null;
}

async function rawBlobRequest(
  path: string,
  options: RequestOptions,
): Promise<ApiBlobResult> {
  const headers: Record<string, string> = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  const res = await fetch(`${API_URL}${path}`, {
    method: options.method ?? "GET",
    headers,
    credentials: "include",
  });

  if (!res.ok) {
    // Only SUCCESS is binary. The backend still renders the standard JSON
    // error envelope on failure, so errors stay identical to every other call.
    const json = (await res.json().catch(() => null)) as ErrorEnvelope | null;
    throw new ApiError(
      json?.error?.code ?? "INTERNAL_SERVER_ERROR",
      json?.error?.message ?? `Request failed (${res.status})`,
      res.status,
      json?.error?.details ?? null,
    );
  }

  return {
    blob: await res.blob(),
    filename: parseContentDispositionFilename(
      res.headers.get("content-disposition"),
    ),
    contentType: res.headers.get("content-type"),
  };
}

/**
 * Binary sibling of {@link api}, with the same 401 → refresh → retry-once
 * contract.
 *
 * A plain `<a href>` cannot be used for these downloads: the access token lives
 * in memory and is never a cookie, so an ordinary navigation would arrive
 * unauthenticated. The bytes have to come back through fetch.
 */
export async function apiBlob(
  path: string,
  options: RequestOptions = {},
): Promise<ApiBlobResult> {
  try {
    return await rawBlobRequest(path, options);
  } catch (error) {
    if (
      error instanceof ApiError &&
      error.status === 401 &&
      !options._retry &&
      !options.skipRefresh
    ) {
      try {
        await refreshAccessToken();
      } catch {
        throw error;
      }
      return rawBlobRequest(path, { ...options, _retry: true });
    }
    throw error;
  }
}

/** Resolves a stored avatar path (/uploads/...) to an absolute URL. */
export function resolveAssetUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith("http")) return path;
  const origin =
    process.env.NEXT_PUBLIC_API_ORIGIN ?? "http://localhost:4000";
  return `${origin}${path}`;
}
