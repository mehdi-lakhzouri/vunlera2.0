import createClient from "openapi-fetch";

import { ApiError } from "./errors";
import type { ResponseMeta } from "./models";
import type { paths } from "./schema";

/** With the global prefix: `http://localhost:4001/api/v1`. */
export const API_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4001/api/v1"
).replace(/\/+$/, "");

/** Paths, parameters and bodies are checked against the API's own schema. */
export const http = createClient<paths>({
  // The paths of the schema already carry the prefix.
  baseUrl: API_URL.replace(/\/api\/v1$/, ""),
  credentials: "include",
  // Looked up at each call, so that tests can replace it.
  fetch: (request) => globalThis.fetch(request),
});

export interface Envelope<T> {
  data: T;
  meta: ResponseMeta;
}

interface FetchResult<T> {
  data?: Envelope<T>;
  error?: unknown;
  response: Response;
}

/** What the application does when a request shows that the session changed. */
export interface SessionEvents {
  /** Asks the user to confirm who they are. False when they give up. */
  reauthenticate: () => Promise<boolean>;
  ended: () => void;
  mfaPending: () => void;
}

let events: SessionEvents | null = null;

export function listenToSession(listener: SessionEvents): () => void {
  events = listener;
  return () => {
    if (events === listener) events = null;
  };
}

const MFA_PENDING = new Set(["MFA_ENROLLMENT_REQUIRED", "MFA_STEP_UP_REQUIRED"]);

/**
 * For every request made with a session, including Better Auth's. Once the user
 * has confirmed their identity, the refused request is sent again.
 */
export async function withSession<T>(request: () => Promise<T>): Promise<T> {
  try {
    return await request();
  } catch (error) {
    if (!(error instanceof ApiError) || !events) throw error;
    if (error.code === "SESSION_NOT_FRESH" && (await events.reauthenticate())) {
      return request();
    }
    if (error.status === 401) events.ended();
    if (MFA_PENDING.has(error.code)) events.mfaPending();
    throw error;
  }
}

export const networkError = () =>
  new ApiError("NETWORK_ERROR", "The API cannot be reached.", 0);

function toApiError(body: unknown, response: Response): ApiError {
  const { error, meta } = (body ?? {}) as {
    error?: { code: string; message: string; details?: unknown };
    meta?: ResponseMeta;
  };
  return new ApiError(
    error?.code ?? "INTERNAL_SERVER_ERROR",
    error?.message ?? response.statusText,
    response.status,
    {
      details: error?.details,
      requestId: meta?.requestId,
      retryAfter: Number(response.headers.get("Retry-After")) || undefined,
    },
  );
}

/** Sends a request of `http` and gives its envelope, or throws an ApiError. */
export function call<T>(
  send: () => Promise<FetchResult<T>>,
): Promise<Envelope<T>> {
  return withSession(async () => {
    let result: FetchResult<T>;
    try {
      result = await send();
    } catch (error) {
      // TanStack Query cancels requests that nothing needs any more.
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      throw networkError();
    }
    if (!result.data) throw toApiError(result.error, result.response);
    return result.data;
  });
}

/** The same, when `meta` does not matter. */
export const callData = <T>(
  send: () => Promise<FetchResult<T>>,
): Promise<T> => call(send).then(({ data }) => data);

/** Every page of a list, for the few screens that need it whole. */
export async function everyPage<T>(
  load: (page: number) => Promise<Envelope<T[]>>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 1; ; page++) {
    const { data, meta } = await load(page);
    rows.push(...data);
    if (page >= (meta.pagination?.totalPages ?? 1)) return rows;
  }
}
