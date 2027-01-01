import { HttpText } from "@/components/findings/detail/http-text"
import { Integrity } from "@/components/findings/detail/integrity"
import { DetailField, DetailSection } from "@/components/shared/detail-sheet"
import { formatDuration } from "@/components/scans/scan-meta"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import type { FindingEvidence, FindingExchange } from "@/lib/api/models"
import { formatDateTime } from "@/lib/utils"

/** A request and its answer, as they were kept. */
export function HttpExchange({
  exchange,
  item: { attack, evidence },
}: {
  exchange: FindingExchange
  item: Pick<FindingEvidence, "attack" | "evidence">
}) {
  const { statusCode, sentAt, durationMs } = exchange
  return (
    <div className="flex flex-col gap-4">
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Message title="HTTP request" note="What ZAP sent.">
          <HttpText label="Request headers" text={exchange.requestHead} mark={attack} />
          <HttpText
            label="Request body"
            text={exchange.requestBody}
            mark={attack}
            none={exchange.truncated ? "No body was kept." : "No body."}
          />
        </Message>
        <Message
          title="HTTP response"
          note={statusCode ? `The application answered ${statusCode}.` : "Nothing answered."}
        >
          {exchange.responseHead ? (
            <>
              <HttpText
                label="Response headers"
                text={exchange.responseHead}
                mark={evidence}
              />
              <HttpText
                label="Response body"
                text={exchange.responseBody}
                mark={evidence}
                none={
                  exchange.responseLength > 0
                    ? "The body is not a text: it was not kept."
                    : "The body is empty."
                }
                note={extractNote(exchange)}
              />
            </>
          ) : null}
        </Message>
      </div>
      <DetailSection title="When, and is it unchanged?">
        <DetailField label="Sent">
          {sentAt ? formatDateTime(sentAt) : "The report does not tell"}
        </DetailField>
        <DetailField label="Duration">
          {durationMs === null
            ? "Not known"
            : durationMs < 1000
              ? `${durationMs} ms`
              : formatDuration(durationMs / 1000)}
        </DetailField>
        <Integrity exchange={exchange} />
      </DetailSection>
    </div>
  )
}

const Message = ({
  title,
  note,
  children,
}: {
  title: string
  note: string
  children: React.ReactNode
}) => (
  <Card className="min-w-0">
    <CardHeader>
      <CardTitle>{title}</CardTitle>
      <CardDescription>{note}</CardDescription>
    </CardHeader>
    <CardContent className="flex flex-col gap-4">{children}</CardContent>
  </Card>
)

// A whole answer may be shorter too: its secrets are hidden.
const extractNote = ({ responseBody, responseLength, truncated }: FindingExchange) =>
  truncated && responseBody && responseBody.length < responseLength
    ? `An extract. The whole answer had ${responseLength.toLocaleString("en-GB")} characters.`
    : undefined
