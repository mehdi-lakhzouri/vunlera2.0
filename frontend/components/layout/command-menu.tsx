"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import {
  CommandDialog, CommandEmpty, CommandGroup, CommandInput,
  CommandItem, CommandList, CommandSeparator,
} from "@/components/ui/command"
import {
  LayoutDashboard, FolderOpen, Target, ScanLine, Bug, FileText,
  Users, Plus, Moon, Sun, Settings,
} from "lucide-react"
import { useTheme } from "@/components/theme-provider"

interface CommandMenuProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function CommandMenu({ open, onOpenChange }: CommandMenuProps) {
  const router = useRouter()
  const { theme, setTheme } = useTheme()

  const runCommand = React.useCallback((command: () => void) => {
    onOpenChange(false)
    command()
  }, [onOpenChange])

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput placeholder="Search or run a command..." />
      <CommandList>
        <CommandEmpty>No results found.</CommandEmpty>
        <CommandGroup heading="Navigate">
          <CommandItem onSelect={() => runCommand(() => router.push("/dashboard"))}>
            <LayoutDashboard className="size-4" />Overview
          </CommandItem>
          <CommandItem onSelect={() => runCommand(() => router.push("/projects"))}>
            <FolderOpen className="size-4" />Projects
          </CommandItem>
          <CommandItem onSelect={() => runCommand(() => router.push("/targets"))}>
            <Target className="size-4" />Targets
          </CommandItem>
          <CommandItem onSelect={() => runCommand(() => router.push("/scans"))}>
            <ScanLine className="size-4" />Scans
          </CommandItem>
          <CommandItem onSelect={() => runCommand(() => router.push("/findings"))}>
            <Bug className="size-4" />Findings
          </CommandItem>
          <CommandItem onSelect={() => runCommand(() => router.push("/reports"))}>
            <FileText className="size-4" />Reports
          </CommandItem>
          <CommandItem onSelect={() => runCommand(() => router.push("/admin/users"))}>
            <Users className="size-4" />Users
          </CommandItem>
          <CommandItem onSelect={() => runCommand(() => router.push("/settings"))}>
            <Settings className="size-4" />Settings
          </CommandItem>
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Actions">
          <CommandItem onSelect={() => runCommand(() => router.push("/projects"))}>
            <Plus className="size-4" />Create Project
          </CommandItem>
          <CommandItem onSelect={() => runCommand(() => router.push("/targets"))}>
            <Plus className="size-4" />Add Target
          </CommandItem>
          <CommandItem onSelect={() => runCommand(() => router.push("/scans"))}>
            <ScanLine className="size-4" />Start New Scan
          </CommandItem>
          <CommandItem onSelect={() => runCommand(() => router.push("/admin/users"))}>
            <Users className="size-4" />Manage Users
          </CommandItem>
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Preferences">
          <CommandItem onSelect={() => runCommand(() => setTheme(theme === "dark" ? "light" : "dark"))}>
            {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
            Toggle Theme
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  )
}
