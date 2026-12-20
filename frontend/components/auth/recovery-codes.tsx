"use client";

import * as React from "react";
import { Copy, Download } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

/** Shown once: the API keeps only an encrypted copy. */
export function RecoveryCodes({
  codes,
  onSaved,
}: {
  codes: string[];
  onSaved: () => void;
}) {
  const text = codes.join("\n");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Recovery codes copied.");
    } catch {
      toast.error("The browser refused the copy. Select the codes instead.");
    }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const link = Object.assign(document.createElement("a"), {
      href: url,
      download: "vunlera-recovery-codes.txt",
    });
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Keep these codes in a safe place. Each one replaces your authenticator
        app once, if you lose it. They will not be shown again.
      </p>
      <ul
        aria-label="Recovery codes"
        className="grid grid-cols-2 gap-2 rounded-2xl border bg-muted/40 p-4 text-center font-mono text-sm"
      >
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" onClick={copy}>
          <Copy className="size-4" /> Copy
        </Button>
        <Button type="button" variant="outline" onClick={download}>
          <Download className="size-4" /> Download
        </Button>
      </div>
      <Button type="button" className="h-10 w-full" onClick={onSaved}>
        I have saved them
      </Button>
    </div>
  );
}
