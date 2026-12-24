import { z } from "zod";

const statement = z.object({
  elementType: z.string(),
  url: z.string().optional(),
  element: z.string().optional(),
  value: z.string().optional(),
  milliseconds: z.number().optional(),
});
const script = z.object({ statements: z.array(statement) });

export interface ScriptStep {
  text: string;
  /** An address, an element of the page or a typed text. */
  detail?: string;
}

function toStep({
  elementType,
  url,
  element,
  value,
  milliseconds,
}: z.infer<typeof statement>): ScriptStep {
  switch (elementType) {
    case "ZestClientLaunch":
      return { text: "Open in Firefox", detail: url };
    case "ZestClientElementScrollTo":
      return { text: "Scroll to", detail: element };
    case "ZestClientElementClear":
      return { text: "Empty", detail: element };
    case "ZestClientElementClick":
      return { text: "Click", detail: element };
    case "ZestActionSleep":
      return { text: `Wait ${(milliseconds ?? 0) / 1000} s` };
    case "ZestClientElementSendKeys":
      if (value === "{{username}}") {
        return { text: "Type the user name in", detail: element };
      }
      if (value === "{{password}}") {
        return { text: "Type the password in", detail: element };
      }
      return { text: `Type “${value ?? ""}” in`, detail: element };
    default:
      // The API accepts none: say so rather than hide it.
      return { text: "Unknown instruction", detail: elementType };
  }
}

/** A Zest script in words. Null: it cannot be read, so show its source. */
export function readScript(content: string): ScriptStep[] | null {
  try {
    return script.parse(JSON.parse(content)).statements.map(toStep);
  } catch {
    return null;
  }
}
