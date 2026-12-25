"use client"

import { useParams } from "next/navigation"

import { EditScanPage } from "@/components/scans/wizard/scan-form-page"

export default function Page() {
  const { id, targetId, scanId } = useParams<{
    id: string
    targetId: string
    scanId: string
  }>()
  return <EditScanPage projectId={id} targetId={targetId} id={scanId} />
}
