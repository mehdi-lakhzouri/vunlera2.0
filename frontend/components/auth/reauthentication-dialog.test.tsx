// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { ReauthenticationDialog } from "@/components/auth/reauthentication-dialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import { http } from "@/lib/api/http";
import { createQueryClient } from "@/lib/api/query";
import { signIn } from "@/lib/auth/auth-client";

vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
const reply = (data: unknown) =>
  (async () => ({ data: { data, meta: {} }, response: new Response() })) as never;

const post = vi.spyOn(http, "POST").mockImplementation(reply({ freshUntil: "" }));
const passkey = vi.spyOn(signIn, "passkey").mockResolvedValue({} as never);

function open(security: { passkeys: unknown[]; totpEnabled: boolean }) {
  vi.spyOn(http, "GET").mockImplementation(reply(security));
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={createQueryClient()}>
      <TooltipProvider>
        <ReauthenticationDialog open onClose={onClose} />
      </TooltipProvider>
    </QueryClientProvider>,
  );
  return onClose;
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const onlyPasskeys = { passkeys: [{ id: "k" }], totpEnabled: false };

it("takes the password of an account that only has passkeys", async () => {
  const onClose = open(onlyPasskeys);
  fireEvent.change(await screen.findByLabelText("Password"), {
    target: { value: "secret" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
  await waitFor(() => expect(onClose).toHaveBeenCalledWith(true));
  expect(post).toHaveBeenCalledWith("/api/v1/sessions/current/reauthenticate", {
    body: { password: "secret" },
  });
});

it("takes a passkey instead", async () => {
  const onClose = open(onlyPasskeys);
  fireEvent.click(await screen.findByRole("button", { name: "Use a passkey" }));
  await waitFor(() => expect(onClose).toHaveBeenCalledWith(true));
  expect(passkey).toHaveBeenCalledOnce();
  expect(post).not.toHaveBeenCalled();
});

it("offers no passkey to an account without one", async () => {
  open({ passkeys: [], totpEnabled: false });
  await screen.findByLabelText("Password");
  expect(screen.queryByRole("button", { name: "Use a passkey" })).toBeNull();
});
