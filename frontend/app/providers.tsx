"use client";

import { SessionProvider } from "@/components/auth/session-provider";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <TooltipProvider delayDuration={200}>
        <SessionProvider>{children}</SessionProvider>
        {/* Below the top bar, which may hold the menu. */}
        <Toaster position="top-right" offset={{ top: 64 }} richColors closeButton />
      </TooltipProvider>
    </ThemeProvider>
  );
}
