"use client"

import Image from "next/image"
import { cn } from "@/lib/utils"

const LOGO_WIDTH = 1448
const LOGO_HEIGHT = 1086

interface DashboardLogoProps {
  collapsed?: boolean
}

export function DashboardLogo({ collapsed = false }: DashboardLogoProps) {
  return (
    <div
      className={cn(
        "flex min-w-0 items-center transition-all duration-200",
        collapsed ? "justify-center" : "justify-start"
      )}
    >
      <div
        className={cn(
          "relative shrink-0 overflow-hidden transition-[width,height] duration-200",
          collapsed ? "size-10" : "h-12 w-[11.75rem]"
        )}
      >
        <Image
          src="/branding/logo2.png"
          alt=""
          width={LOGO_WIDTH}
          height={LOGO_HEIGHT}
          priority
          className={cn(
            "absolute max-w-none dark:hidden",
            collapsed
              ? "-left-0.5 -top-6 w-[7.45rem]"
              : "-left-1.5 -top-[2.875rem] w-[11.875rem]"
          )}
        />
        <Image
          src="/branding/logo1.png"
          alt=""
          width={LOGO_WIDTH}
          height={LOGO_HEIGHT}
          priority
          className={cn(
            "absolute hidden max-w-none dark:block",
            collapsed
              ? "-left-0.5 -top-6 w-[7.45rem]"
              : "-left-1.5 -top-[2.875rem] w-[11.875rem]"
          )}
        />
      </div>
    </div>
  )
}
