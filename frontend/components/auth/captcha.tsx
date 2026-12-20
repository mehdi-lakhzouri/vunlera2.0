"use client";

import * as React from "react";
import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";

import { useTheme } from "@/components/theme-provider";
import { ApiError } from "@/lib/api/errors";

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

/**
 * Cloudflare Turnstile, when it is configured. A token is good for one request:
 * `solve` gives one, and prepares the next.
 */
export function useCaptcha() {
  const ref = React.useRef<TurnstileInstance>(null);
  const { resolvedTheme } = useTheme();

  const widget = SITE_KEY ? (
    <Turnstile
      ref={ref}
      siteKey={SITE_KEY}
      options={{
        theme: resolvedTheme === "dark" ? "dark" : "light",
        size: "flexible",
      }}
    />
  ) : null;

  async function solve<T>(
    request: (token: string | undefined) => Promise<T>,
  ): Promise<T> {
    if (!SITE_KEY) return request(undefined);
    let token: string | undefined;
    try {
      token = await ref.current?.getResponsePromise();
    } catch {
      // Not answered in time: the API would refuse with the same code.
    }
    if (!token) throw new ApiError("MISSING_RESPONSE", "No CAPTCHA token", 400);
    try {
      return await request(token);
    } finally {
      ref.current?.reset();
    }
  }

  return { widget, solve };
}
