import { QueryClientProvider } from "@tanstack/react-query"
import { render } from "@testing-library/react"
import { vi } from "vitest"

import { TooltipProvider } from "@/components/ui/tooltip"
import { meQuery } from "@/lib/api/account"
import type { CurrentUser, GlobalRole } from "@/lib/api/models"
import { createQueryClient } from "@/lib/api/query"

/* For the tests of the screens of the scans. */

export const answer = (data: unknown, total = 1) =>
  ({
    data: { data, meta: { pagination: { page: 1, limit: 10, total, totalPages: 1 } } },
    response: new Response(),
  }) as never

export const refusal = (
  status: number,
  code: string,
  message: string,
  details?: unknown,
) =>
  ({
    error: { data: null, meta: {}, error: { code, message, details } },
    response: new Response(null, { status }),
  }) as never

/** Renders as this user, with a cache of its own. */
export function show(content: React.ReactNode, role: GlobalRole = "PENTESTER") {
  const client = createQueryClient()
  client.setDefaultOptions({ queries: { retry: false, staleTime: 30_000 } })
  client.setQueryData(meQuery.queryKey, {
    userId: "u1",
    name: "Ada",
    role,
  } as CurrentUser)
  return render(
    <QueryClientProvider client={client}>
      <TooltipProvider>{content}</TooltipProvider>
    </QueryClientProvider>,
  )
}

/** What jsdom has not. */
export function completeDom() {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  Element.prototype.scrollIntoView = () => {}
  Element.prototype.hasPointerCapture = () => false
}
