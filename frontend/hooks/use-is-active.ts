import * as React from "react";

const INPUTS = ["pointerdown", "pointermove", "keydown", "scroll"] as const;

/** False once nobody has touched the page for a while. */
export function useIsActive(afterMs = 2 * 60_000): boolean {
  const [active, setActive] = React.useState(true);

  React.useEffect(() => {
    let timer: number;
    const onInput = () => {
      window.clearTimeout(timer);
      setActive(true);
      timer = window.setTimeout(() => setActive(false), afterMs);
    };
    onInput();
    const options = { passive: true, capture: true };
    INPUTS.forEach((type) => window.addEventListener(type, onInput, options));
    return () => {
      window.clearTimeout(timer);
      INPUTS.forEach((type) =>
        window.removeEventListener(type, onInput, options),
      );
    };
  }, [afterMs]);

  return active;
}
