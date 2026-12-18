"use client";

import { Loader2 } from "lucide-react";
import type { ImportOpenApiResult } from "@/lib/api/types";
import { OPENAPI_FRONTEND_MAX_BYTES } from "@/lib/active-scan/openapi-import";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export function OpenApiImportPanel({
  text,
  result,
  busy,
  scopeSelected,
  onTextChange,
  onFileSelect,
  onImport,
}: {
  text: string;
  result: ImportOpenApiResult | null;
  busy: boolean;
  scopeSelected: boolean;
  onTextChange: (value: string) => void;
  onFileSelect: (file: File | undefined) => void;
  onImport: () => void;
}) {
  return (
    <div className="space-y-4 rounded-2xl border border-blue-500/20 bg-blue-500/5 p-4">
      <div>
        <p className="text-sm font-medium">OpenAPI JSON request candidates</p>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          Upload or paste a JSON object up to 750 KiB. Re-import replaces prior
          OpenAPI candidates for this target and scope; values are redacted before
          storage and unsafe operations are excluded.
        </p>
      </div>
      <Input
        type="file"
        accept="application/json,.json"
        onChange={(event) => onFileSelect(event.target.files?.[0])}
      />
      <Textarea
        className="min-h-40 font-mono text-xs"
        value={text}
        placeholder='{"openapi":"3.0.0","paths":{}}'
        onChange={(event) => onTextChange(event.target.value)}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          disabled={!scopeSelected || !text.trim() || busy}
          onClick={onImport}
        >
          {busy && <Loader2 className="size-4 animate-spin" />}
          Import and redact
        </Button>
        <span className="text-xs text-muted-foreground">
          {new TextEncoder().encode(text).byteLength.toLocaleString()} /{" "}
          {OPENAPI_FRONTEND_MAX_BYTES.toLocaleString()} bytes
        </span>
      </div>
      {result ? <ImportResultSummary result={result} /> : null}
    </div>
  );
}

function ImportResultSummary({ result }: { result: ImportOpenApiResult }) {
  const values = [
    ["Imported", result.imported],
    ["Redacted", result.redactionCount],
    ["Duplicate", result.skipped.duplicate],
    ["Out of scope", result.skipped.outOfScope],
    ["Unsupported method", result.skipped.methodNotAllowed],
    ["Unsupported content type", result.skipped.contentTypeNotAllowed],
    ["Dangerous path", result.skipped.dangerousPath],
  ] as const;
  return (
    <div className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(8rem,1fr))]">
      {values.map(([label, value]) => (
        <div key={label} className="rounded-xl border bg-background p-3">
          <div className="text-[11px] text-muted-foreground">{label}</div>
          <div className="mt-1 text-lg font-semibold">{value}</div>
        </div>
      ))}
    </div>
  );
}
