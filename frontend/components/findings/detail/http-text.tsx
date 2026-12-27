import * as React from "react"

/**
 * What an application wrote, which may hold HTML and scripts. It only ever goes
 * through React as text: the browser reads none of it.
 */
export function HttpText({
  label,
  text,
  mark,
  none,
  note,
}: {
  label: string
  text: string | null
  /** What ZAP points at, highlighted where it appears. */
  mark?: string | null
  /** Said in place of an empty text. */
  none?: string
  note?: string
}) {
  const id = React.useId()
  return (
    <div className="min-w-0">
      <h4 id={id} className="mb-1.5 text-xs font-medium text-muted-foreground">
        {label}
      </h4>
      {text ? (
        <pre
          role="region"
          aria-labelledby={id}
          // To scroll it with the keyboard.
          tabIndex={0}
          className="max-h-96 overflow-auto rounded-2xl border bg-muted/40 p-3 font-mono text-xs leading-relaxed break-all whitespace-pre-wrap outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
        >
          {mark ? highlight(text, mark) : text}
        </pre>
      ) : (
        <p className="text-sm text-muted-foreground">{none}</p>
      )}
      {text && note ? (
        <p className="mt-1.5 text-xs text-muted-foreground">{note}</p>
      ) : null}
    </div>
  )
}

/** Shorter, it would light up everywhere. */
const SHORTEST = 3

function highlight(text: string, mark: string): React.ReactNode {
  if (mark.trim().length < SHORTEST) return text
  return text.split(mark).map((part, index) => (
    <React.Fragment key={index}>
      {index > 0 ? (
        <mark className="rounded-sm bg-yellow-500/30 text-foreground">{mark}</mark>
      ) : null}
      {part}
    </React.Fragment>
  ))
}
