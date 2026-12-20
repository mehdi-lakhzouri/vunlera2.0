import { Badge } from "@/components/ui/badge";
import type { ZapFinding } from "@/lib/scanning/types";

export function FindingScanBadges({
  scanMode,
  method,
  authContext,
  protectedRoute,
  className,
}: Pick<
  ZapFinding,
  "scanMode" | "method" | "authContext" | "protectedRoute"
> & { className?: string }) {
  const requestMode =
    method === "POST" ? "Request body" : method === "GET" ? "GET" : null;

  return (
    <>
      <Badge variant="outline" className={className}>
        {scanMode}
      </Badge>
      {authContext?.authProven ? (
        <Badge
          variant="outline"
          className={`${className ?? ""} border-green-500/30 bg-green-500/10 text-green-600`}
        >
          AUTHENTICATED
        </Badge>
      ) : authContext?.profileAttached ? (
        <Badge
          variant="outline"
          className={`${className ?? ""} border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400`}
        >
          AUTH UNPROVEN
        </Badge>
      ) : (
        <Badge
          variant="outline"
          className={`${className ?? ""} bg-muted text-muted-foreground`}
        >
          ANONYMOUS
        </Badge>
      )}
      {protectedRoute === true ? (
        <Badge
          variant="outline"
          className={`${className ?? ""} border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400`}
        >
          PROTECTED ROUTE
        </Badge>
      ) : null}
      {requestMode ? (
        <Badge variant="secondary" className={className}>
          {requestMode}
        </Badge>
      ) : null}
    </>
  );
}
