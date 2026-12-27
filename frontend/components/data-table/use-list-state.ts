import * as React from "react";

import { useDebounced } from "@/hooks/use-debounced";

export interface Sort<Field extends string = string> {
  by: Field;
  order: "asc" | "desc";
}

type Filters = Record<string, string | undefined>;

/**
 * Page, search, sort and filters of a list that the API paginates. `params` is
 * ready for the query string; changing what is listed goes back to page 1.
 */
export function useListState<F extends Filters, Field extends string = string>({
  filters: initialFilters,
  sort: initialSort,
  limit: initialLimit = 10,
  search: initialSearch = "",
  page: initialPage = 1,
}: {
  filters: F;
  sort?: Sort<Field>;
  limit?: number;
  search?: string;
  /** Where the list was left. */
  page?: number;
}) {
  const [page, setPage] = React.useState(initialPage);
  const [limit, setLimit] = React.useState(initialLimit);
  const [search, setSearch] = React.useState(initialSearch);
  const [filters, setFilters] = React.useState(initialFilters);
  const [sort, setSort] = React.useState(initialSort);
  const settledSearch = useDebounced(search.trim());

  const fromPageOne =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setPage(1);
    };

  return {
    page,
    setPage,
    limit,
    setLimit: fromPageOne(setLimit),
    search,
    setSearch: fromPageOne(setSearch),
    sort,
    setSort: fromPageOne(setSort),
    filters,
    setFilter: <K extends keyof F>(name: K, value: F[K]) => {
      setFilters((current) => ({ ...current, [name]: value }));
      setPage(1);
    },
    isFiltered: !!settledSearch || Object.values(filters).some(Boolean),
    reset: () => {
      setSearch("");
      setFilters(
        Object.fromEntries(
          Object.keys(filters).map((name) => [name, undefined]),
        ) as F,
      );
      setPage(1);
    },
    params: { page, limit, search: settledSearch || undefined, ...filters },
  };
}

export type ListState = Pick<
  ReturnType<typeof useListState>,
  | "page"
  | "setPage"
  | "limit"
  | "setLimit"
  | "search"
  | "setSearch"
  | "isFiltered"
  | "reset"
>;
