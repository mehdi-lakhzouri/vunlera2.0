import { DetailField } from "@/components/shared/detail-sheet"
import type { ScanAlert } from "@/lib/api/models"

/** What ZAP wrote in an alert, for a `DetailSection`. */
export const ScannerNotes = ({
  alert: { param, attack, evidence, details },
}: {
  alert: Pick<ScanAlert, "param" | "attack" | "evidence" | "details">
}) => (
  <>
    {param ? (
      <DetailField label="Parameter" wide mono>
        {param}
      </DetailField>
    ) : null}
    {attack ? (
      <DetailField label="What ZAP sent" wide mono>
        {attack}
      </DetailField>
    ) : null}
    {evidence ? (
      <DetailField label="Evidence, an extract without its secrets" wide mono>
        {evidence}
      </DetailField>
    ) : null}
    {details ? (
      <DetailField label="More from ZAP" wide>
        <span className="font-normal whitespace-pre-line">{details}</span>
      </DetailField>
    ) : null}
  </>
)
