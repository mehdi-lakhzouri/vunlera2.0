"use client"

import * as React from "react"
import { usePathname, useRouter } from "next/navigation"
import { Moon, Sun, User } from "lucide-react"

import { useTheme } from "@/components/theme-provider"
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command"
import { useSession } from "@/lib/auth/session"
import { MENU_GROUPS, openTab, tabHref, visibleItems } from "@/lib/navigation"

interface CommandMenuProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function CommandMenu({ open, onOpenChange }: CommandMenuProps) {
  const router = useRouter()
  const pathname = usePathname()
  const { can } = useSession()
  const { resolvedTheme, setTheme } = useTheme()

  // Like a visible link. Without it, the router of Next may open the tab that was
  // in the address when the page was first loaded.
  React.useEffect(() => {
    if (!open) return
    for (const page of MENU_GROUPS.flatMap(({ items }) => items)) {
      for (const { id } of page.tabs ?? []) router.prefetch(tabHref(page, id))
    }
  }, [open, router])

  const run = (command: () => void) => () => {
    onOpenChange(false)
    command()
  }

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput placeholder="Search or run a command..." />
      <CommandList>
        <CommandEmpty>No results found.</CommandEmpty>
        {MENU_GROUPS.map(({ label: heading, items }) => {
          const pages = visibleItems(items, can)
          return pages.length > 0 ? (
            <CommandGroup key={heading} heading={heading}>
              {pages.map((page) => (
                <React.Fragment key={page.href}>
                  <CommandItem onSelect={run(() => router.push(page.href))}>
                    <page.icon />
                    {page.label}
                  </CommandItem>
                  {visibleItems(page.tabs ?? [], can).map(({ id, label, icon: Icon }) => (
                    <CommandItem
                      key={id}
                      value={`${page.label} ${label}`}
                      className="pl-8"
                      onSelect={run(() =>
                        pathname === page.href
                          ? openTab(page, id)
                          : router.push(tabHref(page, id)),
                      )}
                    >
                      <Icon />
                      <span>
                        <span className="text-muted-foreground">{page.label} / </span>
                        {label}
                      </span>
                    </CommandItem>
                  ))}
                </React.Fragment>
              ))}
            </CommandGroup>
          ) : null
        })}
        <CommandSeparator />
        <CommandGroup heading="Preferences">
          <CommandItem onSelect={run(() => router.push("/dashboard/profile"))}>
            <User className="size-4" />
            Profile
          </CommandItem>
          <CommandItem
            onSelect={run(() =>
              setTheme(resolvedTheme === "dark" ? "light" : "dark"),
            )}
          >
            {resolvedTheme === "dark" ? (
              <Sun className="size-4" />
            ) : (
              <Moon className="size-4" />
            )}
            Toggle Theme
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  )
}
