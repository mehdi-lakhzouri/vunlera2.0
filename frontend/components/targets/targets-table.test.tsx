// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { TargetsTable } from "@/components/targets/targets-table"
import { TooltipProvider } from "@/components/ui/tooltip"
import { HOLD_MS } from "@/hooks/use-hold"
import { meQuery } from "@/lib/api/account"
import { http } from "@/lib/api/http"
import type { CurrentUser, ProjectSummary, TargetSummary } from "@/lib/api/models"
import { createQueryClient } from "@/lib/api/query"

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }))

const get = vi.spyOn(http, "GET")
const post = vi.spyOn(http, "POST")
const remove = vi.spyOn(http, "DELETE")

const target = (id: string, status: TargetSummary["status"] = "ACTIVE") =>
  ({
    id,
    projectId: "p1",
    name: `Target ${id}`,
    baseUrl: `https://${id}.example.com`,
    environment: "STAGING",
    status,
    scopeStatus: "APPROVED",
    updatedAt: "2026-12-01T10:00:00.000Z",
  }) as TargetSummary

const answer = (data: unknown, total = 0) =>
  ({
    data: { data, meta: { pagination: { page: 1, limit: 10, total } } },
    response: new Response(),
  }) as never

beforeEach(() => {
  get.mockReset().mockResolvedValue(
    answer([target("one"), target("two"), target("old", "ARCHIVED")], 3),
  )
  post.mockReset().mockResolvedValue(answer({}))
  remove.mockReset().mockResolvedValue(answer({}))
})
afterEach(cleanup)

async function open(
  role: CurrentUser["role"],
  memberRole: ProjectSummary["memberRole"] = null,
) {
  const client = createQueryClient()
  client.setQueryData(meQuery.queryKey, { userId: "u1", role } as CurrentUser)
  const project = { id: "p1", status: "ACTIVE", isOwner: false, memberRole }
  render(
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <TargetsTable project={project as ProjectSummary} />
      </TooltipProvider>
    </QueryClientProvider>,
  )
  await screen.findByText("Target one")
}

const selectAll = () => fireEvent.click(screen.getAllByRole("checkbox")[0])
const click = (name: string, within_ = screen as Pick<typeof screen, "getByRole">) =>
  fireEvent.click(within_.getByRole("button", { name }))
const idsOf = (calls: unknown[][]) =>
  calls.map(([, init]) => (init as { params: { path: { id: string } } }).params.path.id)

it("deletes the selected targets, once confirmed", async () => {
  await open("ADMIN")
  selectAll()
  click("Delete")
  const dialog = await screen.findByRole("alertdialog")
  within(dialog).getByText("Delete 3 targets?")
  expect(remove).not.toHaveBeenCalled()

  const hold = within(dialog).getByRole("button", { name: "Hold to delete" })
  fireEvent.pointerDown(hold, { button: 0 })
  await vi.waitFor(
    () => expect(idsOf(remove.mock.calls)).toEqual(["one", "two", "old"]),
    { timeout: HOLD_MS * 2 },
  )
})

it("archives only what is still active", async () => {
  await open("PENTESTER", "PENTESTER")
  selectAll()
  expect(screen.queryByRole("button", { name: "Delete" })).toBeNull()
  click("Archive")
  const dialog = await screen.findByRole("alertdialog")
  within(dialog).getByText("Archive 2 targets?")
  click("Archive", within(dialog))
  await vi.waitFor(() => expect(idsOf(post.mock.calls)).toEqual(["one", "two"]))
})

it("selects nothing for those who can only read", async () => {
  await open("VIEWER", "VIEWER")
  expect(screen.queryAllByRole("checkbox")).toHaveLength(0)
})
