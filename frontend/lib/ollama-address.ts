import { z } from "zod"

/** Where Ollama listens by default, seen from the AI engine. */
export const OLLAMA_DEFAULTS = { address: "http://127.0.0.1", port: "11434" }

/** `http://host:11434/v1`, or a part of it. The AI engine decides which hosts it accepts. */
const PATTERN =
  /^(?:(https?):\/\/)?([a-z0-9](?:[a-z0-9.-]*[a-z0-9])?|\[[0-9a-f:.]+\])(?::(\d+))?(?:\/v1)?\/?$/i

/** Splits what a person pastes. The port is null when the text has none. */
export function readOllamaAddress(
  text: string,
): { address: string; port: string | null } | null {
  const match = PATTERN.exec(text.trim())
  if (!match) return null
  const [, scheme = "http", host, port] = match
  return { address: `${scheme}://${host}`.toLowerCase(), port: port ?? null }
}

export const ollamaAddressSchema = z.object({
  address: z
    .string()
    .refine((value) => readOllamaAddress(value) !== null, "Use an address such as http://192.168.1.20."),
  port: z
    .string()
    .refine(
      (value) => /^\d{1,5}$/.test(value) && Number(value) >= 1 && Number(value) <= 65535,
      "Enter a port from 1 to 65535.",
    ),
})
