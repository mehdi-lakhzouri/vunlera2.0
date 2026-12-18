import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  api,
  getAccessToken,
  refreshAccessToken,
  setAccessToken,
} from "./client";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const ok = (data: unknown) => jsonResponse(200, { success: true, data });
const unauthorized = () =>
  jsonResponse(401, {
    success: false,
    error: { code: "AUTH_UNAUTHORIZED", message: "nope", details: null },
  });

describe("refreshAccessToken single-flight", () => {
  beforeEach(() => {
    setAccessToken(null);
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shares one /auth/refresh request across concurrent callers", async () => {
    const fetchMock = fetch as ReturnType<typeof vi.fn>;
    // The backend rotates the cookie per refresh: a second concurrent call
    // with the same cookie would race the rotation, so both callers must
    // await the same request.
    fetchMock.mockImplementation(
      () =>
        new Promise((resolve) =>
          setTimeout(() => resolve(ok({ accessToken: "token-1" })), 10),
        ),
    );

    const [a, b, c] = await Promise.all([
      refreshAccessToken(),
      refreshAccessToken(),
      refreshAccessToken(),
    ]);

    expect(a).toBe("token-1");
    expect(b).toBe("token-1");
    expect(c).toBe("token-1");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getAccessToken()).toBe("token-1");
  });

  it("allows a new refresh after the previous one settles", async () => {
    const fetchMock = fetch as ReturnType<typeof vi.fn>;
    fetchMock
      .mockResolvedValueOnce(ok({ accessToken: "token-1" }))
      .mockResolvedValueOnce(ok({ accessToken: "token-2" }));

    await refreshAccessToken();
    await refreshAccessToken();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(getAccessToken()).toBe("token-2");
  });

  it("clears the in-flight slot after a failed refresh so retry is possible", async () => {
    const fetchMock = fetch as ReturnType<typeof vi.fn>;
    fetchMock
      .mockResolvedValueOnce(unauthorized())
      .mockResolvedValueOnce(ok({ accessToken: "token-after-retry" }));

    await expect(refreshAccessToken()).rejects.toMatchObject({ status: 401 });
    await expect(refreshAccessToken()).resolves.toBe("token-after-retry");
  });

  it("a 401 storm through api() triggers exactly one refresh", async () => {
    const fetchMock = fetch as ReturnType<typeof vi.fn>;
    fetchMock.mockImplementation((url: string) => {
      if (String(url).endsWith("/auth/refresh")) {
        return Promise.resolve(ok({ accessToken: "fresh" }));
      }
      // First wave: 401 for stale tokens, 200 once refreshed.
      return getAccessToken() === "fresh"
        ? Promise.resolve(ok({ hello: "world" }))
        : Promise.resolve(unauthorized());
    });

    const results = await Promise.all([
      api("/things/1"),
      api("/things/2"),
      api("/things/3"),
    ]);

    for (const r of results) {
      expect(r.data).toEqual({ hello: "world" });
    }
    const refreshCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).endsWith("/auth/refresh"),
    );
    expect(refreshCalls).toHaveLength(1);
  });
});
