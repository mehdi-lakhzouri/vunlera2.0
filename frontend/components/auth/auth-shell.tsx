import Link from "next/link";
import { BrandMark } from "@/components/landing/brand-mark";
import { LoginThemeToggle } from "@/components/login-theme-toggle";
import { PaletteSwitcher } from "@/components/palette-switcher";

/** Centered single-column shell shared by the public auth pages. */
export function AuthShell({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <main className="relative flex min-h-svh flex-col items-center justify-center bg-muted/30 p-6">
      <div className="absolute inset-x-0 top-0 flex items-center justify-between p-6">
        <Link
          href="/login"
          aria-label="Vunlera — sign in"
          className="rounded-xl focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
        >
          <BrandMark />
        </Link>
        <div className="flex items-center gap-2">
          <PaletteSwitcher className="size-10 border border-border/70 bg-card/80 shadow-sm backdrop-blur" />
          <LoginThemeToggle />
        </div>
      </div>

      <div className="animate-fade-in-up w-full max-w-md rounded-3xl border border-border/60 bg-card/70 p-6 shadow-xl shadow-black/5 backdrop-blur-xl sm:p-8">
        <div className="mb-6 flex flex-col gap-1 text-center">
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          {description ? (
            <p className="text-sm text-balance text-muted-foreground">
              {description}
            </p>
          ) : null}
        </div>
        {children}
      </div>

      {footer ? (
        <div className="mt-6 text-center text-sm text-muted-foreground">
          {footer}
        </div>
      ) : null}
    </main>
  );
}
