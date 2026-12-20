import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { RefreshCw, ShieldOff, XCircle } from "lucide-react"

interface ErrorStateProps {
  type: "unauthorized" | "scan_failed"
  details?: string
  onRetry?: () => void
}

const errorConfigs = {
  unauthorized: { icon: ShieldOff, title: "Unauthorized Action", description: "You do not have permission to perform this action. Contact your administrator." },
  scan_failed: { icon: XCircle, title: "Scan Failed", description: "The scan encountered an error and could not complete. Review the logs for details." },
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
