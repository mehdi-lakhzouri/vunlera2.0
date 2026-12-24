"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { DashboardLogo } from "@/components/layout/dashboard-logo"
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
} from "@/components/ui/navigation-menu"
import { Separator } from "@/components/ui/separator"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { navPart } from "@/hooks/use-nav-layout"
import { useSession } from "@/lib/auth/session"
import {
  isCurrent,
  MAIN_NAV,
  visibleGroups,
  type NavGroup,
  type NavItem,
} from "@/lib/navigation"

/** As in the sidebar: an entry looks the same wherever the menu is. */
const ENTRY =
  "h-8 rounded-xl px-2.5 text-sm font-medium text-sidebar-foreground hover:bg-sidebar-accent! focus:bg-transparent data-active:bg-sidebar-accent! data-active:text-sidebar-accent-foreground data-open:bg-sidebar-accent!"

/** The menu across the top, for more width below. */
export function Navbar({
  children,
}: {
  /** On the right. */
  children: React.ReactNode
}) {
  const { can } = useSession()
  return (
    <header className="sticky top-0 z-40 flex h-14 shrink-0 items-center gap-3 bg-sidebar/95 px-4 text-sidebar-foreground backdrop-blur">
      <Link
        {...navPart("logo")}
        href="/dashboard"
        aria-label="Vunlera IA dashboard"
        className="shrink-0 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-sidebar-ring"
      >
        <DashboardLogo />
      </Link>
      <NavigationMenu viewport={false} className="max-w-none flex-none">
        <NavigationMenuList className="gap-0.5">
          {visibleGroups(MAIN_NAV, can).map((group, index) => (
            <React.Fragment key={group.label}>
              {index > 0 ? (
                <li aria-hidden>
                  <Separator orientation="vertical" className="mx-1.5 h-4!" />
                </li>
              ) : null}
              {group.folded ? (
                <Folded group={group} />
              ) : (
                group.items.map((item) => <Entry key={item.href} item={item} />)
              )}
            </React.Fragment>
          ))}
        </NavigationMenuList>
      </NavigationMenu>
      {children}
    </header>
  )
}

/** Its icon, its name or both: what the width of the window allows. */
function Entry({ item }: { item: NavItem }) {
  const { href, label, icon: Icon } = item
  const pathname = usePathname()
  return (
    <NavigationMenuItem>
      <Tooltip>
        <TooltipTrigger asChild>
          <NavigationMenuLink
            asChild
            active={isCurrent(item, pathname)}
            className={ENTRY}
          >
            <Link {...navPart(href)} href={href} aria-label={label}>
              <Icon className="lg:hidden xl:block" />
              <span className="hidden lg:inline">{label}</span>
            </Link>
          </NavigationMenuLink>
        </TooltipTrigger>
        <TooltipContent className="lg:hidden">{label}</TooltipContent>
      </Tooltip>
    </NavigationMenuItem>
  )
}

function Folded({ group: { label, items } }: { group: NavGroup }) {
  const pathname = usePathname()
  return (
    <NavigationMenuItem>
      <NavigationMenuTrigger
        {...navPart(label)}
        data-active={items.some((item) => isCurrent(item, pathname))}
        className={ENTRY}
      >
        {label}
      </NavigationMenuTrigger>
      <NavigationMenuContent>
        <ul className="grid w-88 gap-0.5">
          {items.map((item) => (
            <li key={item.href}>
              <NavigationMenuLink asChild active={isCurrent(item, pathname)}>
                <Link href={item.href} className="items-start! gap-3!">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                    <item.icon aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-medium">{item.label}</span>
                    <span className="mt-0.5 block text-xs text-pretty text-muted-foreground">
                      {item.tour}
                    </span>
                  </span>
                </Link>
              </NavigationMenuLink>
            </li>
          ))}
        </ul>
      </NavigationMenuContent>
    </NavigationMenuItem>
  )
}
