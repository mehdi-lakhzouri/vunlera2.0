import * as React from "react";

/**
 * What a sheet or a dialog is about. The target outlives `open`, so that the
 * content does not vanish before the closing animation.
 */
export function useTarget<T>() {
  const [open, setOpen] = React.useState(false);
  const [target, setTarget] = React.useState<T>();

  const show = React.useCallback((next: T) => {
    setTarget(next);
    setOpen(true);
  }, []);
  const close = React.useCallback(() => setOpen(false), []);

  return { open, target, show, close, onOpenChange: setOpen };
}
