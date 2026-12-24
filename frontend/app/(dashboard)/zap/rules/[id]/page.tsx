"use client"

import { useParams } from "next/navigation"

import { RulePage } from "@/components/zap/rules/rule-page"

export default function Page() {
  const { id } = useParams<{ id: string }>()
  return <RulePage key={id} id={id} />
}
