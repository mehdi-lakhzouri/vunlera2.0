import * as React from "react";
import { useSearchParams } from "next/navigation";

import { replaceAddress, tabHref, type NavItem } from "@/lib/navigation";

type Values = Record<string, string | undefined>;

/** What the address asked for when the page opened. */
export function useAddressed() {
  const params = useSearchParams();
  const [asked] = React.useState(() => new URLSearchParams(params ?? undefined));

  return {
    text: (name: string) => asked.get(name) || undefined,
    /** Nothing when the address holds something else than one of these. */
    oneOf: <Value extends string>(name: string, values: readonly Value[]) =>
      values.find((value) => value === asked.get(name)),
  };
}

/**
 * Keeps in the address what a tab shows: its view, its search and its filters.
 * One can then link to it, reload it, and come back to it from another page.
 */
export function useKeepAddress(page: NavItem, tab: string, values: Values) {
  const query = new URLSearchParams(
    Object.entries(values).flatMap(([name, value]) =>
      value ? [[name, value]] : [],
    ),
  ).toString();
  const href = tabHref(page, tab) + (query && `&${query}`);

  React.useEffect(() => replaceAddress(href), [href]);
}
