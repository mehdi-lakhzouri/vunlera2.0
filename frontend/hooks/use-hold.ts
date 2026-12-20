import * as React from "react";

/** Long enough to let go of a mistake, short enough not to be a wait. */
export const HOLD_MS = 1000;

/**
 * Runs an action only after the pointer, Enter or Space is held on an element.
 * Letting go, leaving it or losing the focus cancels.
 */
export function useHold(onComplete: () => void) {
  const [holding, setHolding] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);

  React.useEffect(() => () => clearTimeout(timer.current), []);

  const cancel = () => {
    clearTimeout(timer.current);
    timer.current = undefined;
    setHolding(false);
  };

  /** `key` is the one held, when it is not the pointer. */
  const start = (key?: string) => {
    if (timer.current !== undefined) return;
    setHolding(true);
    timer.current = setTimeout(() => {
      cancel();
      if (key) ignoreUntilReleased(key);
      onComplete();
    }, HOLD_MS);
  };

  return {
    holding,
    start,
    cancel,
    handlers: {
      onPointerDown: (event: React.PointerEvent) => {
        if (event.button === 0) start();
      },
      onPointerUp: cancel,
      onPointerLeave: cancel,
      onPointerCancel: cancel,
      onBlur: cancel,
      // A long press opens the browser's own menu on a touch screen.
      onContextMenu: (event: React.MouseEvent) => event.preventDefault(),
      onKeyDown: (event: React.KeyboardEvent) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        if (!event.repeat) start(event.key);
      },
      onKeyUp: cancel,
    },
  };
}

/**
 * The key is still down when the action runs, and the focus moves to another
 * button: without this, its repetition would press that button too.
 */
function ignoreUntilReleased(key: string) {
  const ignore = (event: KeyboardEvent) => {
    if (event.key !== key || !event.repeat) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  const release = (event: KeyboardEvent) => {
    if (event.key === key && event.type === "keyup") event.preventDefault();
    window.removeEventListener("keydown", ignore, true);
    window.removeEventListener("keyup", release, true);
  };
  window.addEventListener("keydown", ignore, true);
  window.addEventListener("keyup", release, true);
}
