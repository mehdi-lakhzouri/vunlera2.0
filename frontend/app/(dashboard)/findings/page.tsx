import { Suspense } from "react"

import { FindingsOverview } from "@/components/findings/list/findings-overview"

export default function Page() {
  return (
    <Suspense>
      <FindingsOverview />
    </Suspense>
  )
}
