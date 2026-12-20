"use client"

import { notFound, usePathname } from "next/navigation"

import { RequirePermission } from "@/components/auth/session-guard"
import { ADMIN_NAV, isCurrent } from "@/lib/navigation"

/** Each administration page asks for the permission of its navigation entry. */
export default function AdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const pathname = usePathname()
  const permission = ADMIN_NAV.find((item) => isCurrent(item, pathname))?.permission
  if (!permission) notFound()
  return <RequirePermission permission={permission}>{children}</RequirePermission>
}
