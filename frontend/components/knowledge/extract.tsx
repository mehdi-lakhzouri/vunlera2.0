import * as React from "react"

const FENCE = /^```[^\n]*\n([\s\S]*?)\n?```$/gm

/**
 * What a public document says, as text: a page never runs or loads any of it. Only the
 * code stands out.
 */
export function Extract({ children }: { children: string }) {
  const parts = children.split(FENCE)
  return (
    <div className="flex max-w-prose flex-col gap-3">
      {parts.map((part, index) => {
        // What a group of a pattern matches comes at the odd places.
        if (index % 2 === 1) {
          return (
            <pre
              key={index}
              tabIndex={0}
              className="overflow-x-auto rounded-xl border bg-muted/50 p-3 font-mono text-xs leading-relaxed outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
            >
              <code>{part}</code>
            </pre>
          )
        }
        const text = part.trim()
        return text ? (
          <p key={index} className="leading-relaxed break-words whitespace-pre-line">
            <Inline>{text}</Inline>
          </p>
        ) : null
      })}
    </div>
  )
}

const Inline = ({ children }: { children: string }) =>
  children.split(/`([^`\n]+)`/).map((part, index) =>
    index % 2 === 1 ? (
      <code key={index} className="rounded-md bg-muted px-1 py-0.5 font-mono text-[0.9em]">
        {part}
      </code>
    ) : (
      <React.Fragment key={index}>{part}</React.Fragment>
    ),
  )
