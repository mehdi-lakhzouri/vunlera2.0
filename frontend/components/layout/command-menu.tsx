"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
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
import { MENU_NAV, visibleItems } from "@/lib/navigation"

interface CommandMenuProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function CommandMenu({ open, onOpenChange }: CommandMenuProps) {
  const router = useRouter()
  const { can } = useSession()
  const { resolvedTheme, setTheme } = useTheme()

  const run = (command: () => void) => () => {
    onOpenChange(false)
    command()
  }

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput placeholder="Search or run a command..." />
      <CommandList>
        <CommandEmpty>No results found.</CommandEmpty>
        <CommandGroup heading="Navigate">
          {visibleItems(MENU_NAV, can).map(({ href, label, icon: Icon }) => (
            <CommandItem key={href} onSelect={run(() => router.push(href))}>
              <Icon className="size-4" />
              {label}
            </CommandItem>
          ))}
          <CommandItem onSelect={run(() => router.push("/dashboard/profile"))}>
            <User className="size-4" />
            Profile
          </CommandItem>
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Preferences">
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
