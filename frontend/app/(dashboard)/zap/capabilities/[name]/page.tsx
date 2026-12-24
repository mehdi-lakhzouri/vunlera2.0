"use client"

import { useParams } from "next/navigation"

import { CapabilityPage } from "@/components/zap/capabilities/capability-page"

export default function Page() {
  const { name } = useParams<{ name: string }>()
  return <CapabilityPage slug={name} />
}
