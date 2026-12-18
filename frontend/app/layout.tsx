import type { Metadata } from "next";
// Self-hosted Geist fonts from the `geist` package; no build-time Google fetch.
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";
import { cn } from "@/lib/utils";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: "SSTM — Smart Security Testing",
  description: "Smart Security Testing & Management Platform",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn(
        "h-full",
        "antialiased",
        GeistSans.variable,
        GeistMono.variable,
        "font-sans",
      )}
    >
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var p=localStorage.getItem('color-scheme');if(p!=='default'&&p!=='amber'&&p!=='cobalt')p='amber';document.documentElement.setAttribute('data-palette',p);}catch(e){document.documentElement.setAttribute('data-palette','amber');}",
          }}
        />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
