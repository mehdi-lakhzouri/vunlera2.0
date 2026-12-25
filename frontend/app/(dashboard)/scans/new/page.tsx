import { Suspense } from "react"

import { NewScanPage } from "@/components/scans/wizard/scan-form-page"

export default function Page() {
  return (
    <Suspense>
      <NewScanPage />
    </Suspense>
  )
}
