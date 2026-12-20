import * as React from "react";

/**
 * Reads what the link of an e-mail carries, then removes it from the address bar
 * so that it stays out of the history and of `Referer` headers. Undefined until
 * the page is in a browser.
 */
export function useLinkParams<const Name extends string>(
  ...names: Name[]
): Record<Name, string | null> | undefined {
  const [params, setParams] = React.useState<Record<Name, string | null>>();

  React.useEffect(() => {
    const { search, hash, pathname } = window.location;
    const query = new URLSearchParams(search);
    const fragment = new URLSearchParams(hash.slice(1));
    // The URL is not known to the server: it can only be read here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setParams((current) => {
      if (current) return current;
      return Object.fromEntries(
        names.map((name) => [name, fragment.get(name) ?? query.get(name)]),
      ) as Record<Name, string | null>;
    });
    window.history.replaceState(null, "", pathname);
    // Once: the address bar no longer has them afterwards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return params;
}
