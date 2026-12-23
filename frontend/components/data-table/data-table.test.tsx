// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Users } from "lucide-react";
import { afterEach, expect, it, vi } from "vitest";

import { DataTable } from "@/components/data-table/data-table";
import { useListState } from "@/components/data-table/use-list-state";
import { ApiError } from "@/lib/api/errors";

afterEach(cleanup);

interface Row {
  id: string;
  name: string;
}

function List({
  rows,
  error = null,
  total = 25,
  onParams,
}: {
  rows?: Row[];
  error?: unknown;
  total?: number;
  onParams?: (params: object) => void;
}) {
  const list = useListState<{ role: string | undefined }, "name">({
    filters: { role: undefined },
  });
  onParams?.({ ...list.params, sort: list.sort });
  return (
    <DataTable<Row, "name">
      label="People"
      columns={[
        { id: "name", header: "Name", cell: ({ row }) => row.original.name },
        {
          id: "actions",
          cell: ({ row }) => (
            <button aria-haspopup="menu">Menu of {row.original.name}</button>
          ),
        },
      ]}
      getRowId={({ id }) => id}
      query={{
        data: rows && {
          data: rows,
          meta: {
            requestId: "r",
            timestamp: "t",
            pagination: { page: 1, limit: 10, total, totalPages: 3 },
          } as never,
        },
        error,
        isPending: !rows && !error,
        isPlaceholderData: false,
        refetch: vi.fn(),
      }}
      list={list}
      sortable={["name"]}
      filters={
        <button onClick={() => list.setFilter("role", "ADMIN")}>Admins</button>
      }
      empty={{ icon: Users, title: "Nobody yet", description: "Invite someone." }}
    />
  );
}

it("announces that it loads", () => {
  render(<List />);
  expect(screen.getByRole("table").getAttribute("aria-busy")).toBe("true");
});

it("tells an empty list from filters without result", () => {
  render(<List rows={[]} />);
  expect(screen.queryByText("Nobody yet")).not.toBeNull();

  fireEvent.click(screen.getByText("Admins"));
  expect(screen.queryByText("No match")).not.toBeNull();

  fireEvent.click(screen.getByText("Clear filters"));
  expect(screen.queryByText("Nobody yet")).not.toBeNull();
});

it("offers to retry after an error", () => {
  render(<List error={new ApiError("INTERNAL_ERROR", "Oops", 500)} />);
  expect(screen.queryByRole("table")).toBeNull();
  expect(screen.queryByRole("button", { name: /again|retry/i })).not.toBeNull();
});

it("lets the API sort and paginate, from page 1 after a change", () => {
  const onParams = vi.fn();
  render(<List rows={[{ id: "1", name: "Ann" }]} onParams={onParams} />);

  fireEvent.click(screen.getByRole("button", { name: /next page/i }));
  expect(onParams).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }));

  fireEvent.click(screen.getByRole("button", { name: "Name" }));
  expect(onParams).toHaveBeenLastCalledWith(
    expect.objectContaining({ page: 1, sort: { by: "name", order: "asc" } }),
  );
  expect(
    screen.getByRole("columnheader", { name: "Name" }).getAttribute("aria-sort"),
  ).toBe("ascending");
});

it("goes back a page when the last one is emptied", () => {
  const onParams = vi.fn();
  const ann = { id: "1", name: "Ann" };
  const { rerender } = render(<List rows={[ann]} total={11} onParams={onParams} />);
  fireEvent.click(screen.getByRole("button", { name: /next page/i }));
  expect(onParams).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }));

  rerender(<List rows={[]} total={10} onParams={onParams} />);
  expect(onParams).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 }));
});

it("moves between the menus of the rows, and stays there after a deletion", () => {
  const ann = { id: "1", name: "Ann" };
  const bob = { id: "2", name: "Bob" };
  const cat = { id: "3", name: "Cat" };
  const menuOf = (name: string) =>
    screen.getByRole("button", { name: `Menu of ${name}` });
  const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });

  const { rerender } = render(<List rows={[ann, bob, cat]} />);
  menuOf("Ann").focus();
  press("ArrowDown");
  expect(document.activeElement).toBe(menuOf("Bob"));
  press("End");
  expect(document.activeElement).toBe(menuOf("Cat"));
  press("ArrowUp");

  // The same cells, or an open menu would close with each new render.
  const before = menuOf("Bob");
  rerender(<List rows={[ann, bob, cat]} />);
  expect(menuOf("Bob")).toBe(before);

  rerender(<List rows={[ann, cat]} />);
  expect(document.activeElement).toBe(menuOf("Cat"));
});
