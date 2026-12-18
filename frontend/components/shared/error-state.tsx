import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { WifiOff, Target, ShieldOff, AlertTriangle, XCircle, FileX, RefreshCw, Globe } from "lucide-react"

interface ErrorStateProps {
  type: "zap_unavailable" | "target_unreachable" | "unauthorized" | "out_of_scope" | "scan_failed" | "report_failed" | "rag_failed" | "playwright_failed"
  details?: string
  onRetry?: () => void
}

const errorConfigs = {
  zap_unavailable: { icon: WifiOff, title: "ZAP Service Unavailable", description: "Cannot connect to OWASP ZAP. Scans are currently disabled. Check your integration settings." },
  target_unreachable: { icon: Globe, title: "Target Unreachable", description: "The target URL could not be reached. Verify the URL is correct and reachable from the scanner." },
  unauthorized: { icon: ShieldOff, title: "Unauthorized Action", description: "You do not have permission to perform this action. Contact your administrator." },
  out_of_scope: { icon: Target, title: "Target Out of Scope", description: "This action is blocked because the target or endpoint is outside the defined scope." },
  scan_failed: { icon: XCircle, title: "Scan Failed", description: "The scan encountered an error and could not complete. Review the logs for details." },
  report_failed: { icon: FileX, title: "Report Generation Failed", description: "Could not generate the report. Verify all findings have required data." },
  rag_failed: { icon: RefreshCw, title: "RAG Sync Failed", description: "Knowledge source synchronization failed. AI enrichment may be incomplete." },
  playwright_failed: { icon: AlertTriangle, title: "Playwright Login Failed", description: "Browser automation could not complete the login flow. Review the auth profile configuration." },
}

export function ErrorState({ type, details, onRetry }: ErrorStateProps) {
  const config = errorConfigs[type]
  const Icon = config.icon
  return (
    <Alert variant="destructive" className="border-destructive/50">
      <Icon className="size-4" />
      <AlertTitle>{config.title}</AlertTitle>
      <AlertDescription className="mt-1">
        <p>{config.description}</p>
        {details && <p className="mt-1 font-mono text-xs opacity-80">{details}</p>}
        {onRetry && (
          <Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>
            <RefreshCw className="size-3 mr-1" />Retry
          </Button>
        )}
      </AlertDescription>
    </Alert>
  )
}
