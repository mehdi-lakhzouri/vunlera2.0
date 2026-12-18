"use client";

import * as React from "react";
import {
  CheckCircle2,
  FileUp,
  Loader2,
  Upload,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { ApiError } from "@/lib/api/client";
import { invitationsApi } from "@/lib/api/endpoints";
import type {
  BulkInviteEntry,
  BulkInviteResult,
  UserRole,
} from "@/lib/api/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ROLES: UserRole[] = ["ADMIN", "PENTESTER", "VIEWER"];

/** One parsed row shown in the preview, valid or not. */
interface PreviewItem {
  email: string;
  role: UserRole;
  valid: boolean;
  reason?: string;
}

function isRole(value: string): value is UserRole {
  return (ROLES as string[]).includes(value);
}

/** Split pasted text on newlines, commas, semicolons, or whitespace. */
function parsePastedEmails(text: string, role: UserRole): PreviewItem[] {
  const tokens = text
    .split(/[\s,;]+/)
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  const seen = new Set<string>();
  const items: PreviewItem[] = [];
  for (const email of tokens) {
    if (seen.has(email)) continue;
    seen.add(email);
    items.push({
      email,
      role,
      valid: EMAIL_RE.test(email),
      reason: EMAIL_RE.test(email) ? undefined : "Invalid email",
    });
  }
  return items;
}

/** Parse a CSV with a required `email,role` header row. */
function parseCsv(text: string): PreviewItem[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const header = lines[0].toLowerCase().replace(/\s/g, "");
  const hasHeader = header.includes("email") && header.includes("role");
  const rows = hasHeader ? lines.slice(1) : lines;

  const seen = new Set<string>();
  const items: PreviewItem[] = [];
  for (const line of rows) {
    const [rawEmail = "", rawRole = ""] = line.split(",");
    const email = rawEmail.trim().toLowerCase();
    const role = rawRole.trim().toUpperCase();
    if (!email) continue;
    if (seen.has(email)) continue;
    seen.add(email);

    if (!EMAIL_RE.test(email)) {
      items.push({ email, role: "VIEWER", valid: false, reason: "Invalid email" });
    } else if (!isRole(role)) {
      items.push({
        email,
        role: "VIEWER",
        valid: false,
        reason: role ? `Unknown role "${rawRole.trim()}"` : "Missing role",
      });
    } else {
      items.push({ email, role, valid: true });
    }
  }
  return items;
}

export function BulkInviteDialog({
  open,
  onOpenChange,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const [tab, setTab] = React.useState<"paste" | "csv">("paste");
  const [pasteText, setPasteText] = React.useState("");
  const [pasteRole, setPasteRole] = React.useState<UserRole>("PENTESTER");
  const [csvItems, setCsvItems] = React.useState<PreviewItem[]>([]);
  const [csvName, setCsvName] = React.useState<string | null>(null);
  const [dragOver, setDragOver] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [result, setResult] = React.useState<BulkInviteResult | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);

  const items = tab === "paste" ? parsePastedEmails(pasteText, pasteRole) : csvItems;
  const validItems = items.filter((i) => i.valid);
  const invalidCount = items.length - validItems.length;

  function reset() {
    setTab("paste");
    setPasteText("");
    setPasteRole("PENTESTER");
    setCsvItems([]);
    setCsvName(null);
    setResult(null);
    setSubmitting(false);
  }

  function handleOpenChange(next: boolean) {
    if (!next) reset();
    onOpenChange(next);
  }

  async function readFile(file: File) {
    if (!file.name.toLowerCase().endsWith(".csv")) {
      toast.error("Please select a .csv file.");
      return;
    }
    const text = await file.text();
    setCsvItems(parseCsv(text));
    setCsvName(file.name);
  }

  async function submit() {
    const entries: BulkInviteEntry[] = validItems.map((i) => ({
      email: i.email,
      role: i.role,
    }));
    if (entries.length === 0) return;
    setSubmitting(true);
    try {
      const { data } = await invitationsApi.bulkCreate(entries);
      setResult(data);
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : "Bulk invite failed.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  function finish() {
    toast.success(
      result
        ? `${result.invited} invited, ${result.skipped} skipped.`
        : "Done.",
    );
    onDone();
    handleOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Bulk invite users</DialogTitle>
          <DialogDescription>
            Invite up to 50 people at once by pasting emails or uploading a CSV.
          </DialogDescription>
        </DialogHeader>

        {result ? (
          <ResultSummary result={result} />
        ) : (
          <Tabs value={tab} onValueChange={(v) => setTab(v as "paste" | "csv")}>
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="paste">Paste emails</TabsTrigger>
              <TabsTrigger value="csv">Upload CSV</TabsTrigger>
            </TabsList>

            <TabsContent value="paste" className="space-y-3 pt-3">
              <div className="space-y-1.5">
                <Label htmlFor="bulk-emails">Email addresses</Label>
                <Textarea
                  id="bulk-emails"
                  rows={5}
                  placeholder={"one per line, or comma-separated\nalice@company.com\nbob@company.com"}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Role for all pasted emails</Label>
                <Select
                  value={pasteRole}
                  onValueChange={(v) => setPasteRole(v as UserRole)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ADMIN">Admin</SelectItem>
                    <SelectItem value="PENTESTER">Pentester</SelectItem>
                    <SelectItem value="VIEWER">Viewer</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </TabsContent>

            <TabsContent value="csv" className="space-y-3 pt-3">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) void readFile(file);
                }}
                className={cn(
                  "flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-8 text-center transition-colors",
                  dragOver
                    ? "border-primary bg-primary/5"
                    : "border-border hover:bg-muted/40",
                )}
              >
                <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  {csvName ? <FileUp className="size-5" /> : <Upload className="size-5" />}
                </span>
                <span className="text-sm font-medium">
                  {csvName ?? "Drop a .csv file here or click to browse"}
                </span>
                <span className="text-xs text-muted-foreground">
                  Expected format: <code>email,role</code> (header row required)
                </span>
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void readFile(file);
                  e.target.value = "";
                }}
              />
            </TabsContent>

            {items.length > 0 ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-foreground">
                    {validItems.length} valid email{validItems.length === 1 ? "" : "s"}
                  </span>
                  {invalidCount > 0 ? (
                    <span className="text-destructive">{invalidCount} invalid</span>
                  ) : null}
                </div>
                <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto rounded-2xl border bg-muted/30 p-2">
                  {items.map((item) => (
                    <Badge
                      key={item.email}
                      variant="outline"
                      title={item.reason}
                      className={cn(
                        "gap-1 rounded-lg font-normal",
                        item.valid
                          ? "border-green-500/30 bg-green-500/10 text-green-700"
                          : "border-destructive/30 bg-destructive/10 text-destructive",
                      )}
                    >
                      {item.valid ? (
                        <CheckCircle2 className="size-3" />
                      ) : (
                        <XCircle className="size-3" />
                      )}
                      {item.email}
                      {item.valid && tab === "csv" ? (
                        <span className="opacity-60">· {item.role.toLowerCase()}</span>
                      ) : null}
                    </Badge>
                  ))}
                </div>
              </div>
            ) : null}
          </Tabs>
        )}

        <DialogFooter>
          {result ? (
            <Button onClick={finish}>Done</Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => handleOpenChange(false)}>
                Cancel
              </Button>
              <Button
                onClick={submit}
                disabled={submitting || validItems.length === 0}
              >
                {submitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" /> Sending…
                  </>
                ) : (
                  `Send ${validItems.length} invitation${validItems.length === 1 ? "" : "s"}`
                )}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ResultSummary({ result }: { result: BulkInviteResult }) {
  const skipped = result.results.filter((r) => r.status === "skipped");
  return (
    <div className="space-y-4 py-2">
      <div className="flex items-center gap-3 rounded-2xl border bg-muted/30 px-4 py-3">
        <span className="flex size-10 items-center justify-center rounded-full bg-green-500/10 text-green-600">
          <CheckCircle2 className="size-5" />
        </span>
        <div className="text-sm">
          <span className="font-semibold text-green-700">
            {result.invited} invited
          </span>
          <span className="mx-1.5 text-muted-foreground">•</span>
          <span className="font-medium text-muted-foreground">
            {result.skipped} skipped
          </span>
        </div>
      </div>

      {skipped.length > 0 ? (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">
            Skipped addresses
          </p>
          <div className="max-h-40 space-y-1 overflow-y-auto rounded-2xl border bg-muted/30 p-2">
            {skipped.map((item) => (
              <div
                key={item.email}
                className="flex items-center justify-between gap-3 rounded-xl bg-background px-3 py-1.5 text-sm"
              >
                <span className="truncate">{item.email}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {item.reason ?? "Skipped"}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
