import { afterEach, describe, expect, it, vi } from "vitest";

import { hasPermission } from "./permissions";
import { destination, loginPath } from "./session";

const at = (url: string) =>
  vi.stubGlobal("window", { location: new URL(url, "https://app.test") });

afterEach(() => vi.unstubAllGlobals());

const complete = { mfaStatus: "satisfied" } as const;

describe("where a session leads", () => {
  it("comes back to the requested page", () => {
    at("/login?next=%2Fprojects%3Fpage%3D2");
    expect(destination(complete)).toBe("/projects?page=2");
  });

  it.each([
    "https://evil.test",
    "//evil.test",
    "/\\evil.test",
    "javascript:alert(1)",
  ])("never leaves the application: %s", (next) => {
    at(`/login?next=${encodeURIComponent(next)}`);
    expect(destination(complete)).toBe("/dashboard");
  });

  it("asks for the second factor first, and remembers the page", () => {
    at("/login?next=%2Fprojects");
    expect(destination({ mfaStatus: "enrollment_required" })).toBe(
      "/mfa?next=%2Fprojects",
    );
  });

  it("remembers the page of an ended session", () => {
    at("/admin/users?role=ADMIN");
    expect(loginPath()).toBe("/login?next=%2Fadmin%2Fusers%3Frole%3DADMIN");
  });
});

describe("permissions", () => {
  it("reserves the administration for ADMIN", () => {
    expect(hasPermission("ADMIN", "user:manage")).toBe(true);
    expect(hasPermission("PENTESTER", "project:manage")).toBe(false);
    expect(hasPermission("VIEWER", "audit-log:read")).toBe(false);
  });
});
