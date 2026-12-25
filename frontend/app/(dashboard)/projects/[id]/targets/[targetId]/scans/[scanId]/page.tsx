"use client"

import { useParams } from "next/navigation"

import { ScanPage } from "@/components/scans/detail/scan-page"

export default function Page() {
  const { id, targetId, scanId } = useParams<{
    id: string
    targetId: string
    scanId: string
  }>()
  return <ScanPage key={scanId} projectId={id} targetId={targetId} id={scanId} />
}
