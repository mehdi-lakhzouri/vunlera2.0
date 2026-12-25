import { z } from "zod"

import type { ScanSummary } from "@/lib/api/models"

/** Tells enough to show the file. The API reads all of it again, and decides. */
const schema = z.object({
  "@programName": z.string().includes("ZAP"),
  "@version": z.string().optional(),
  "@generated": z.string().optional(),
  site: z.array(
    z.object({
      alerts: z.array(
        z.object({
          riskcode: z.coerce.number().int().min(0).max(3),
          instances: z.array(z.unknown()),
        }),
      ),
    }),
  ),
})

const RISKS = ["informational", "low", "medium", "high"] as const

export interface ReportContent {
  version: string | null
  generatedAt: string | null
  sites: number
  /** One for each address, as the API counts them. */
  alerts: NonNullable<ScanSummary["alerts"]>
}

/** Null: this file is not the JSON report of ZAP. */
export async function readReport(file: Blob): Promise<ReportContent | null> {
  let report: z.infer<typeof schema>
  try {
    report = schema.parse(JSON.parse(await file.text()))
  } catch {
    return null
  }
  const alerts = { high: 0, medium: 0, low: 0, informational: 0 }
  for (const { riskcode, instances } of report.site.flatMap(({ alerts }) => alerts)) {
    alerts[RISKS[riskcode]] += instances.length
  }
  const generated = new Date(report["@generated"] ?? "")
  return {
    version: report["@version"] || null,
    generatedAt: Number.isNaN(generated.getTime()) ? null : generated.toISOString(),
    sites: report.site.length,
    alerts,
  }
}

/** 2.4 MB, 310 KB. */
export const formatSize = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`
