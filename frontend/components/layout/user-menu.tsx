"use client"

import * as React from "react"
import Link from "next/link"
import { LogOut, Settings, User } from "lucide-react"

import { RoleBadge } from "@/components/shared/badges"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { CurrentUser } from "@/lib/api/models"
import { useSignOut } from "@/lib/auth/session"
import { cn, initials } from "@/lib/utils"

export function UserAvatar({
  name,
  className,
}: {
  name: string
  className?: string
}) {
  return (
    <Avatar className={cn("size-8 shrink-0 rounded-lg after:rounded-lg", className)}>
      <AvatarFallback className="rounded-[inherit] bg-primary text-xs font-bold text-primary-foreground">
        {initials(name)}
      </AvatarFallback>
    </Avatar>
  )
}

/** The account menu of the sidebar and of the top bar, around their own trigger. */
export function UserMenu({
  user,
  children,
  ...content
}: {
  user: CurrentUser
  children: React.ReactNode
} & Pick<React.ComponentProps<typeof DropdownMenuContent>, "side" | "align">) {
  const { signOut, isSigningOut } = useSignOut()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent sideOffset={8} className="w-60" {...content}>
        <DropdownMenuLabel className="flex items-center gap-3 px-3 py-2.5 font-normal">
          <UserAvatar name={user.name} className="size-10" />
          <div className="flex min-w-0 flex-col gap-1">
            <span className="truncate text-sm leading-none font-semibold text-foreground">
              {user.name}
            </span>
            <span className="truncate text-xs text-muted-foreground">
              {user.email}
            </span>
            <RoleBadge role={user.role} className="h-4 px-1.5 py-0 text-[10px]" />
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/dashboard/profile">
            <User className="text-muted-foreground" /> Profile
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/settings">
            <Settings className="text-muted-foreground" /> Settings
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          disabled={isSigningOut}
          onSelect={() => signOut()}
        >
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
