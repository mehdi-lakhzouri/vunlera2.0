import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { errorMessage, isApiError } from "./errors";
import { call, callData, http, listenToSession } from "./http";

const meta = { requestId: "req-1", timestamp: "2026-12-20T10:00:00Z" };

const ok = (data: unknown) =>
  Response.json({ data, meta, error: null }, { status: 200 });

const refused = (
  status: number,
  code: string,
  { details = null, headers = {} }: { details?: unknown; headers?: HeadersInit } = {},
) =>
  Response.json(
    { data: null, meta, error: { code, message: `API: ${code}`, details } },
    { status, headers },
  );

const me = () => callData(() => http.GET("/api/v1/users/me"));

describe("the API client", () => {
  const fetchMock = vi.fn<(request: Request) => Promise<Response>>();
  const events = {
    reauthenticate: vi.fn<() => Promise<boolean>>(),
    ended: vi.fn(),
    mfaPending: vi.fn(),
  };
  let stop: () => void;

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    stop = listenToSession(events);
  });

  afterEach(() => {
    stop();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  it("sends the session cookie and opens the envelope", async () => {
    fetchMock.mockResolvedValue(ok([{ id: "1" }]));

    const { data, meta: received } = await call(() =>
      http.GET("/api/v1/audit-logs", {
        params: { query: { action: ["LOGIN_FAILED", "LOGOUT"], page: 2 } },
      }),
    );

    const request = fetchMock.mock.calls[0][0];
    expect(request.credentials).toBe("include");
    expect(request.url).toMatch(
      /\/api\/v1\/audit-logs\?action=LOGIN_FAILED&action=LOGOUT&page=2$/,
    );
    expect(data).toEqual([{ id: "1" }]);
    expect(received.requestId).toBe("req-1");
  });

  it("keeps the code, the fields and the request of a refusal", async () => {
    const details = [{ field: "name", messages: ["name is too long"] }];
    fetchMock.mockResolvedValue(refused(400, "VALIDATION_ERROR", { details }));

    const error = await me().catch((e: unknown) => e);

    expect(isApiError(error, "VALIDATION_ERROR")).toBe(true);
    expect(error).toMatchObject({
      status: 400,
      issues: details,
      extra: { requestId: "req-1" },
    });
  });

  it("says when to retry after too many requests", async () => {
    fetchMock.mockResolvedValue(
      refused(429, "RATE_LIMIT_EXCEEDED", { headers: { "Retry-After": "42" } }),
    );

    const error = await me().catch((e: unknown) => e);

    expect(errorMessage(error)).toBe("Too many requests. Retry in 42 seconds.");
  });

  it("tells a network failure from an answer", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(me()).rejects.toMatchObject({ code: "NETWORK_ERROR" });
    expect(events.ended).not.toHaveBeenCalled();
  });

  it("repeats a critical action once the identity is confirmed", async () => {
    fetchMock
      .mockResolvedValueOnce(refused(403, "SESSION_NOT_FRESH"))
      .mockResolvedValueOnce(ok({ userId: "1" }));
    events.reauthenticate.mockResolvedValue(true);

    await expect(me()).resolves.toEqual({ userId: "1" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not repeat it when the user gives up", async () => {
    fetchMock.mockResolvedValue(refused(403, "SESSION_NOT_FRESH"));
    events.reauthenticate.mockResolvedValue(false);

    await expect(me()).rejects.toMatchObject({ code: "SESSION_NOT_FRESH" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("announces an ended session and a missing second factor", async () => {
    fetchMock.mockResolvedValueOnce(refused(401, "UNAUTHORIZED"));
    await expect(me()).rejects.toMatchObject({ status: 401 });
    expect(events.ended).toHaveBeenCalledOnce();

    fetchMock.mockResolvedValueOnce(refused(403, "MFA_STEP_UP_REQUIRED"));
    await expect(me()).rejects.toMatchObject({ status: 403 });
    expect(events.mfaPending).toHaveBeenCalledOnce();
  });
});
