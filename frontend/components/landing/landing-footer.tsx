"use client"

/**
 * Footer.
 *
 * Four link columns over a large, low-contrast wordmark, closed by a status bar.
 * Links that point at console routes are `next/link`; in-page anchors stay
 * plain `<a>` so they do not trigger a navigation.
 */

import * as React from "react"
import Link from "next/link"
import { ArrowUpRight, BookOpen, CodeXml, Mail, ShieldCheck } from "lucide-react"

import { cn } from "@/lib/utils"
import { BrandMark } from "@/components/landing/brand-mark"
import {
  Reveal,
  Stagger,
  StaggerItem,
} from "@/components/landing/motion-primitives"

interface FooterLink {
  label: string
  href: string
  external?: boolean
}

const COLUMNS: { title: string; links: FooterLink[] }[] = [
  {
    title: "Platform",
    links: [
      { label: "How it works", href: "#pipeline" },
      { label: "Capabilities", href: "#platform" },
      { label: "Evidence model", href: "#evidence" },
      { label: "FAQ", href: "#faq" },
    ],
  },
  {
    title: "Console",
    links: [
      { label: "Overview", href: "/dashboard" },
      { label: "Targets", href: "/targets" },
      { label: "Scans", href: "/scans" },
      { label: "Findings", href: "/findings" },
      { label: "Reports", href: "/reports" },
    ],
  },
  {
    title: "Governance",
    links: [
      { label: "Active scan policies", href: "/active-scan-policies" },
      { label: "Guardrails", href: "/active-scan-guardrails" },
      { label: "Approvals", href: "/active-scan-approvals" },
      { label: "Audit logs", href: "/admin/audit-logs" },
    ],
  },
  {
    title: "Resources",
    links: [
      {
        label: "OWASP ZAP",
        href: "https://www.zaproxy.org/docs/",
        external: true,
      },
      {
        label: "OWASP Top 10",
        href: "https://owasp.org/www-project-top-ten/",
        external: true,
      },
      { label: "Sign in", href: "/login" },
      { label: "Account settings", href: "/settings" },
    ],
  },
]

export function LandingFooter() {
  const year = new Date().getFullYear()

  return (
    <footer className="relative overflow-hidden border-t border-border/60 bg-muted/25">
      {/* Oversized wordmark bleeding off the bottom edge. */}
      <p
        aria-hidden
        className="font-heading pointer-events-none absolute -bottom-8 left-1/2 w-full -translate-x-1/2 text-center text-[22vw] leading-none font-semibold tracking-tighter text-foreground/[0.035] select-none sm:-bottom-14"
      >
        VUNLERA
      </p>

      <div className="relative mx-auto max-w-6xl px-5 py-16 sm:px-6 sm:py-20">
        <div className="grid grid-cols-2 gap-x-8 gap-y-12 lg:grid-cols-[minmax(0,1.4fr)_repeat(4,minmax(0,1fr))]">
          <Reveal direction="up" className="col-span-2 lg:col-span-1">
            <Link
              href="/"
              className="inline-flex rounded-2xl outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
              aria-label="Vunlera — home"
            >
              <BrandMark />
            </Link>
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted-foreground">
              Governed OWASP ZAP scanning with a qualification pipeline that has
              to prove itself against sealed evidence.
            </p>
            <div className="mt-6 flex items-center gap-2">
              {[
                { icon: CodeXml, label: "Repository", href: "#" },
                { icon: BookOpen, label: "Documentation", href: "#" },
                { icon: Mail, label: "Contact", href: "#" },
              ].map((social) => (
                <a
                  key={social.label}
                  href={social.href}
                  aria-label={social.label}
                  className="inline-flex size-9 items-center justify-center rounded-xl border border-border/60 bg-card text-muted-foreground transition-all duration-300 hover:-translate-y-0.5 hover:border-[var(--brand-a)]/40 hover:text-[var(--brand-a)] focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none"
                >
                  <social.icon className="size-4" />
                </a>
              ))}
            </div>
          </Reveal>

          {COLUMNS.map((column, columnIndex) => (
            <Stagger key={column.title} step={0.05} delay={0.04 * columnIndex}>
              <StaggerItem direction="up">
                <p className="text-xs font-semibold tracking-[0.14em] text-foreground uppercase">
                  {column.title}
                </p>
              </StaggerItem>
              <ul className="mt-4 space-y-2.5">
                {column.links.map((link) => (
                  <StaggerItem key={link.label} direction="up" as="li">
                    {link.external ? (
                      <a
                        href={link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={linkClass}
                      >
                        {link.label}
                        <ArrowUpRight className="size-3 opacity-0 transition-opacity group-hover/link:opacity-100" />
                      </a>
                    ) : link.href.startsWith("#") ? (
                      <a href={link.href} className={linkClass}>
                        {link.label}
                      </a>
                    ) : (
                      <Link href={link.href} className={linkClass}>
                        {link.label}
                      </Link>
                    )}
                  </StaggerItem>
                ))}
              </ul>
            </Stagger>
          ))}
        </div>

        {/* ── Status bar ────────────────────────────────────────────────── */}
        <div className="mt-16 flex flex-col items-start gap-4 border-t border-border/60 pt-8 sm:flex-row sm:items-center">
          <p className="text-xs text-muted-foreground">
            © {year} Vunlera. Smart Security Testing Module.
          </p>

          <span className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-card px-3 py-1.5 text-xs text-muted-foreground sm:ml-auto">
            <span className="relative flex size-1.5">
              <span className="animate-brand-pulse-ring absolute inline-flex size-full rounded-full bg-emerald-500" />
              <span className="relative inline-flex size-1.5 rounded-full bg-emerald-500" />
            </span>
            All systems operational
          </span>

          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck className="size-3.5 text-[var(--brand-a)]" />
            Fail-closed by design
          </span>
        </div>
      </div>
    </footer>
  )
}

const linkClass = cn(
  "group/link inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:outline-none",
)
