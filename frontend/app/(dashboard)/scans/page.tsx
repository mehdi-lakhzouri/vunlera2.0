import { Suspense } from "react"

import { ScansOverview } from "@/components/scans/list/scans-overview"

export default function Page() {
  return (
    <Suspense>
      <ScansOverview />
    </Suspense>
  )
}
