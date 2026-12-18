import type { Metadata } from "next"

import { LoginShowcase } from "@/components/auth/login-showcase"
import { LoginPanel } from "@/components/auth/login-panel"

export const metadata: Metadata = {
  title: "Sign in — Vunlera",
  description: "Sign in to your Vunlera workspace.",
}

/**
 * Split sign-in: the brand showcase carries the product story on large screens,
 * the form panel carries the work. Below `lg` the showcase drops out entirely
 * and the form gets the full width — nothing important lives only in the
 * showcase.
 */
export default function LoginPage() {
  return (
    <main className="grid min-h-svh grid-cols-1 bg-background lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <LoginShowcase />
      <LoginPanel />
    </main>
  )
}
