"use client"

import { useParams } from "next/navigation"

import { PolicyPage } from "@/components/zap/policies/policy-page"

export default function Page() {
  const { id } = useParams<{ id: string }>()
  return <PolicyPage key={id} id={id} />
}
