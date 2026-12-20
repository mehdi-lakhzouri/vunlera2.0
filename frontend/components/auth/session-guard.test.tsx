// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { RequirePermission, SessionGuard } from "@/components/auth/session-guard";
import type { GlobalRole } from "@/lib/api/models";
import { hasPermission, type Permission } from "@/lib/auth/permissions";
import { useSession } from "@/lib/auth/session";

const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("@/lib/auth/session", async (original) => ({
  ...(await original<typeof import("@/lib/auth/session")>()),
  useSession: vi.fn(),
}));

type Session = ReturnType<typeof useSession>;

function signedIn(role: GlobalRole, mfaStatus = "satisfied") {
  vi.mocked(useSession).mockReturnValue({
    user: { role, mfaStatus },
    status: "authenticated",
    can: (permission: Permission) => hasPermission(role, permission),
  } as Session);
}

const noSession = (status: Session["status"]) =>
  vi.mocked(useSession).mockReturnValue({ user: null, status } as Session);

beforeEach(() => {
  replace.mockReset();
  window.history.replaceState(null, "", "/projects?page=2");
});
afterEach(cleanup);

it("shows the application to a complete session", () => {
  signedIn("VIEWER");
  render(<SessionGuard>content</SessionGuard>);
  expect(screen.queryByText("content")).not.toBeNull();
  expect(replace).not.toHaveBeenCalled();
});

it("sends a visitor to sign in, then back", () => {
  noSession("anonymous");
  render(<SessionGuard>content</SessionGuard>);
  expect(screen.queryByText("content")).toBeNull();
  expect(replace).toHaveBeenCalledWith("/login?next=%2Fprojects%3Fpage%3D2");
});

it("asks for the missing second factor first", () => {
  signedIn("ADMIN", "enrollment_required");
  render(<SessionGuard>content</SessionGuard>);
  expect(screen.queryByText("content")).toBeNull();
  expect(replace).toHaveBeenCalledWith("/mfa?next=%2Fprojects%3Fpage%3D2");
});

it("does not take an unreachable API for a signed-out user", () => {
  noSession("unreachable");
  render(<SessionGuard>content</SessionGuard>);
  expect(screen.queryByRole("button", { name: "Retry" })).not.toBeNull();
  expect(replace).not.toHaveBeenCalled();
});

it.each([
  ["ADMIN", true],
  ["PENTESTER", false],
  ["VIEWER", false],
] as const)("opens user management to %s: %s", (role, allowed) => {
  signedIn(role);
  render(<RequirePermission permission="user:manage">users</RequirePermission>);
  expect(screen.queryByText("users") !== null).toBe(allowed);
});
