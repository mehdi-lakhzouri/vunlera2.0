// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest"

import { Extract } from "@/components/knowledge/extract"
import { GuidancePanel } from "@/components/knowledge/guidance-panel"
import { KnowledgePanel } from "@/components/knowledge/knowledge-panel"
import { answer, completeDom, refusal, show } from "@/components/scans/scan-testing"
import { http } from "@/lib/api/http"
import type { Guidance, Knowledge, KnowledgePassage, KnowledgeSource } from "@/lib/api/models"

const source: KnowledgeSource = {
  source: "CHEAT_SHEETS",
  name: "OWASP Cheat Sheet Series",
  homeUrl: "https://guides.test/",
  license: "CC BY-SA 4.0",
  licenseUrl: "https://licence.test/",
  notice: "By its team.",
  version: "0123456789abcdef",
  syncedAt: "2026-12-29T10:00:00.000Z",
  passages: 3069,
  added: 4,
  removed: 0,
}
const passage: KnowledgePassage = {
  id: "k1",
  source: "CHEAT_SHEETS",
  title: "SQL Injection Prevention",
  headings: ["Defenses", "Prepared statements"],
  content: 'Use `bind()`.\n\n```java\nrun("<b>x</b>");\n```\n\n<img src=x onerror="window.ran = true">',
  url: "https://guides.test/sql#prepared",
  match: "CITED",
}
const guidance: Guidance = {
  builtAt: "2026-12-29T10:00:00.000Z",
  complete: true,
  fix: [passage, { ...passage, id: "k2", headings: ["Escaping"], match: "RELATED" }],
  weakness: [],
  risk: [],
  sources: [source],
}
const knowledge: Knowledge = {
  builtAt: "2026-12-29T10:00:00.000Z",
  rebuildNeeded: false,
  waiting: false,
  running: false,
  done: 10,
  total: 10,
  requestedAt: "2026-12-29T10:00:00.000Z",
  finishedAt: "2026-12-29T10:03:00.000Z",
  error: null,
  sources: [source],
}

const get = vi.spyOn(http, "GET")
const post = vi.spyOn(http, "POST")
const replies = (data: unknown, profiles: unknown = [{ name: "EMBEDDING", enabled: true }]) =>
  get.mockImplementation((async (path: string) =>
    path.endsWith("/profiles") ? answer(profiles) : answer(data)) as never)

beforeAll(completeDom)
beforeEach(() => {
  get.mockReset()
  post.mockReset()
})
afterEach(cleanup)

it("shows an extract as text, and runs none of it", () => {
  const { container } = show(<Extract>{passage.content}</Extract>)
  expect(container.querySelector("img, b")).toBeNull()
  expect("ran" in window).toBe(false)
  expect(container.querySelector("pre")?.textContent).toBe('run("<b>x</b>");')
  expect(screen.getByText("bind()").tagName).toBe("CODE")
  expect(container.textContent).not.toContain("```")
})

it("keeps an exact link apart from a computed one", async () => {
  replies(guidance)
  show(<GuidancePanel findingId="f1" />)
  expect(await screen.findByText("Cited by ZAP")).toBeTruthy()
  expect(screen.getByText("Related topic")).toBeTruthy()
  // A group without an extract has no title.
  expect(screen.getByRole("heading", { name: "Fix it" })).toBeTruthy()
  expect(screen.queryByRole("heading", { name: "Understand the weakness" })).toBeNull()
  // Closed until somebody opens it.
  expect(screen.queryByRole("link", { name: "Read the original" })).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: /Escaping/ }))
  expect(await screen.findByText(/Nobody checked that it applies/)).toBeTruthy()
  expect(screen.getByRole("link", { name: "Read the original" }).getAttribute("href")).toBe(
    passage.url,
  )
})

it("shows the licence of what it quotes", async () => {
  replies(guidance)
  show(<GuidancePanel findingId="f1" />)
  const licence = await screen.findByRole("link", { name: "CC BY-SA 4.0" })
  expect(licence.getAttribute("href")).toBe("https://licence.test/")
})

it("says why there is no guidance", async () => {
  const nothing = { fix: [], sources: [] }
  replies({ ...guidance, ...nothing })
  show(<GuidancePanel findingId="f1" />)
  expect(await screen.findByText(/No document is close enough/)).toBeTruthy()
  cleanup()
  replies({ ...guidance, ...nothing, builtAt: null, complete: false })
  show(<GuidancePanel findingId="f1" />)
  expect(await screen.findByText("No knowledge base yet")).toBeTruthy()
  cleanup()
  replies({ ...guidance, complete: false })
  show(<GuidancePanel findingId="f1" />)
  expect(await screen.findByText("The search is not available")).toBeTruthy()
  cleanup()
  get.mockImplementation((async () => refusal(404, "NOT_FOUND", "Gone.")) as never)
  show(<GuidancePanel findingId="f1" />)
  expect(await screen.findByRole("button", { name: "Retry" })).toBeTruthy()
})

it("starts an update", async () => {
  replies(knowledge)
  post.mockImplementation((async () => answer({ ...knowledge, waiting: true })) as never)
  show(<KnowledgePanel />, "ADMIN")
  expect(await screen.findByText("3,069")).toBeTruthy()
  expect(screen.getByText("0123456789ab")).toBeTruthy()
  fireEvent.click(screen.getByRole("button", { name: "Update knowledge" }))
  await waitFor(() => expect(post).toHaveBeenCalledWith("/api/v1/knowledge/sync"))
})

it("follows an update that runs", async () => {
  replies({ ...knowledge, running: true, done: 25, total: 100 })
  show(<KnowledgePanel />, "ADMIN")
  expect(await screen.findByText(/25 of 100 passages/)).toBeTruthy()
  expect(screen.getByRole<HTMLButtonElement>("button", { name: /Updating…/ }).disabled).toBe(true)
})

it("says what an administrator has to do", async () => {
  replies({ ...knowledge, rebuildNeeded: true, error: "Qdrant does not answer." })
  show(<KnowledgePanel />, "ADMIN")
  expect(await screen.findByText("Rebuild needed")).toBeTruthy()
  expect(screen.getByText(/Qdrant does not answer. The previous version/)).toBeTruthy()
  cleanup()
  replies({ ...knowledge, builtAt: null }, [])
  show(<KnowledgePanel />, "ADMIN")
  expect(await screen.findByText("No embedding model is chosen")).toBeTruthy()
  expect(
    screen.getByRole<HTMLButtonElement>("button", { name: "Update knowledge" }).disabled,
  ).toBe(true)
})
