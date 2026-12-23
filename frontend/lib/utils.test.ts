// @vitest-environment jsdom
import { expect, it } from "vitest";

import { closeFromOverlayOnly, humanize } from "@/lib/utils";

/** What Radix sends to the dialog below when the user clicks on `target`. */
function clickOutside(html: string): boolean {
  document.body.innerHTML = html;
  const event = new CustomEvent("pointerDownOutside", {
    cancelable: true,
    detail: { originalEvent: { target: document.body.firstElementChild } },
  });
  closeFromOverlayOnly(event as never);
  return !event.defaultPrevented;
}

it("closes a dialog from its overlay", () => {
  expect(
    clickOutside('<div data-slot="sheet-overlay" data-state="open"></div>'),
  ).toBe(true);
});

it.each([
  ["a button of the dialog above", "<button>Cancel</button>"],
  [
    "the overlay of the dialog above, which this click closed",
    '<div data-slot="alert-dialog-overlay" data-state="closed"></div>',
  ],
  ["a toast", "<li data-sonner-toast></li>"],
])("keeps it open after a click on %s", (_, html) => {
  expect(clickOutside(html)).toBe(false);
});

it("humanizes codes and keeps their acronyms", () => {
  expect(humanize("PROJECT_MEMBER_ADDED")).toBe("Project member added");
  expect(humanize("AI_MODEL_CREATED")).toBe("AI model created");
  expect(humanize("ai_provider")).toBe("AI provider");
  expect(humanize("ZAP_API_KEY_REPLACED")).toBe("ZAP API key replaced");
  expect(humanize("EMAIL_CHANGED")).toBe("Email changed");
});
