import * as React from "react";
import { flushSync } from "react-dom";

/** Where the pages are listed: down the left side, or across the top. */
export type NavLayout = "sidebar" | "navbar";

const KEY = "nav-layout";
const CHANGED = "nav-layout-change";
/** Names the parts that travel, in globals.css. */
const MOVING = "nav-moving";
export const NAV_SWITCH_ID = "nav-layout-switch";

function read(): NavLayout {
  try {
    return window.localStorage.getItem(KEY) === "navbar" ? "navbar" : "sidebar";
  } catch {
    return "sidebar";
  }
}

function subscribe(notify: () => void) {
  // The other tabs of the browser follow.
  window.addEventListener("storage", notify);
  window.addEventListener(CHANGED, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(CHANGED, notify);
  };
}

/** Each entry of the menu slides from its former place to the new one. */
function setNavLayout(layout: NavLayout) {
  const root = document.documentElement;
  if (layout === read() || root.classList.contains(MOVING)) return;

  const apply = () => {
    const focused = document.activeElement;
    try {
      window.localStorage.setItem(KEY, layout);
    } catch {
      return; // The browser refuses to store anything.
    }
    flushSync(() => window.dispatchEvent(new Event(CHANGED)));
    // Each layout has its own switch.
    if (!focused?.isConnected) document.getElementById(NAV_SWITCH_ID)?.focus();
  };

  const animates =
    "startViewTransition" in document &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches &&
    // The browser runs one transition at a time.
    !root.dataset.themeTransition;
  if (!animates) return apply();

  root.classList.add(MOVING);
  const transition = document.startViewTransition(apply);
  // Skipped, for instance in a hidden tab: the layout still changes.
  transition.ready.catch(() => undefined);
  void transition.finished.finally(() => root.classList.remove(MOVING));
}

export const useNavLayout = () =>
  [
    React.useSyncExternalStore(subscribe, read, (): NavLayout => "sidebar"),
    setNavLayout,
  ] as const;

/** Marks what is on both layouts, so that it slides instead of blinking. */
export const navPart = (name: string) => ({
  "data-nav-part": "",
  style: {
    "--nav-part": `nav-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
  } as React.CSSProperties,
});
