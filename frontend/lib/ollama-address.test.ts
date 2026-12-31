import { describe, expect, it } from "vitest"

import { ollamaAddressSchema, readOllamaAddress } from "@/lib/ollama-address"

describe("readOllamaAddress", () => {
  it.each([
    ["http://127.0.0.1", "http://127.0.0.1", null],
    ["http://192.168.1.20:11434/v1", "http://192.168.1.20", "11434"],
    ["  HTTPS://Ollama.Internal:443/ ", "https://ollama.internal", "443"],
    ["localhost:11500", "http://localhost", "11500"],
    ["http://[::1]:11434", "http://[::1]", "11434"],
  ])("splits %s", (text, address, port) => {
    expect(readOllamaAddress(text)).toEqual({ address, port })
  })

  it.each([
    "",
    "ftp://host",
    "http://",
    "http://user:pass@host",
    "http://host/api",
    "http://host?x=1",
    "http://ho st",
  ])("refuses %j", (text) => {
    expect(readOllamaAddress(text)).toBeNull()
  })
})

it.each(["0", "65536", "", "1.5", "-1", "abc"])("refuses the port %j", (port) => {
  expect(ollamaAddressSchema.safeParse({ address: "http://localhost", port }).success).toBe(false)
})
