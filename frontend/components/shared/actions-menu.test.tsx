// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { Pencil, Trash2 } from "lucide-react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { ActionsMenu } from "@/components/shared/actions-menu"
import { HOLD_MS } from "@/hooks/use-hold"

const edit = vi.fn()
const ask = vi.fn()
const remove = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  render(
    <ActionsMenu
      label="Actions for Acme"
      actions={[
        { label: "Edit", icon: Pencil, shortcut: "E", onSelect: edit },
        {
          label: "Delete",
          icon: Trash2,
          shortcut: "Delete",
          destructive: true,
          onSelect: ask,
          onHold: remove,
        },
      ]}
    />
  )
  fireEvent.keyDown(screen.getByRole("button"), { key: "Enter" })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const menu = () => screen.getByRole("menu")
const deletion = () => screen.getByRole("menuitem", { name: "Hold to delete" })
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms))

it("deletes once the item was held long enough, and not before", () => {
  fireEvent.pointerDown(deletion(), { button: 0 })
  wait(HOLD_MS - 1)
  expect(remove).not.toHaveBeenCalled()
  wait(1)
  expect(remove).toHaveBeenCalledOnce()
  expect(ask).not.toHaveBeenCalled()
})

it.each(["pointerUp", "pointerLeave", "pointerCancel", "blur"] as const)(
  "cancels on %s",
  (end) => {
    fireEvent.pointerDown(deletion(), { button: 0 })
    wait(HOLD_MS / 2)
    fireEvent[end](deletion())
    wait(HOLD_MS)
    expect(remove).not.toHaveBeenCalled()
  }
)

it("cancels when the menu closes", () => {
  fireEvent.keyDown(menu(), { key: "Delete" })
  fireEvent.keyDown(deletion(), { key: "Escape" })
  wait(HOLD_MS)
  expect(remove).not.toHaveBeenCalled()
})

it("ignores a click, and asks when pressed without a pointer", () => {
  fireEvent.click(deletion(), { detail: 1 })
  expect(ask).not.toHaveBeenCalled()
  fireEvent.click(deletion(), { detail: 0 })
  expect(ask).toHaveBeenCalledOnce()
  expect(remove).not.toHaveBeenCalled()
})

it.each(["Delete", "Backspace"])("is held with %s from any item", (key) => {
  fireEvent.keyDown(menu(), { key })
  expect(document.activeElement).toBe(deletion())
  wait(HOLD_MS)
  expect(remove).toHaveBeenCalledOnce()
})

it("runs the action of a letter, but not a browser shortcut", () => {
  fireEvent.keyDown(menu(), { key: "e", ctrlKey: true })
  expect(edit).not.toHaveBeenCalled()
  fireEvent.keyDown(menu(), { key: "e" })
  expect(edit).toHaveBeenCalledOnce()
})
