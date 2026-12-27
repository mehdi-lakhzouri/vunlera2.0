import { Copy, ShieldAlert } from "lucide-react"
import { toast } from "sonner"

import { DetailField } from "@/components/shared/detail-sheet"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { FindingExchange } from "@/lib/api/models"

/** The API computes the fingerprint again at each reading, and says if it differs. */
export const Integrity = ({
  exchange: { sha256, intact },
}: {
  exchange: Pick<FindingExchange, "sha256" | "intact">
}) => (
  <>
    <DetailField label="Integrity" wide>
      {intact ? (
        <>
          <Badge variant="outline">Unchanged</Badge>
          <span className="mt-1 block text-xs font-normal text-muted-foreground">
            It is still what was collected. That says nothing about whether the finding is
            true.
          </span>
        </>
      ) : (
        <Alert variant="destructive">
          <ShieldAlert />
          <AlertTitle>Changed since it was collected</AlertTitle>
          <AlertDescription>
            It no longer matches its fingerprint. Do not rely on it.
          </AlertDescription>
        </Alert>
      )}
    </DetailField>
    <DetailField label="SHA-256 fingerprint" wide mono>
      <span className="flex items-center justify-between gap-2">
        {sha256}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Copy the fingerprint"
          onClick={() =>
            void navigator.clipboard
              .writeText(sha256)
              .then(() => toast.success("Fingerprint copied."))
          }
        >
          <Copy />
        </Button>
      </span>
    </DetailField>
  </>
)
