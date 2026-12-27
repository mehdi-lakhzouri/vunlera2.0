"use client"

import { useParams } from "next/navigation"

import { FindingPage } from "@/components/findings/detail/finding-page"

export default function Page() {
  const { id } = useParams<{ id: string }>()
  return <FindingPage key={id} id={id} />
}
