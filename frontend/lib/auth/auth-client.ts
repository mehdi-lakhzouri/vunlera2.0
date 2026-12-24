import { passkeyClient } from "@better-auth/passkey/client";
import { createAuthClient } from "better-auth/client";
import { twoFactorClient } from "better-auth/client/plugins";

import { ApiError } from "@/lib/api/errors";
import { API_URL, networkError, withSession } from "@/lib/api/http";

/** Better Auth's own protocol: no envelope, HttpOnly session cookie. */
const client = createAuthClient({
  baseURL: `${API_URL}/auth`,
  plugins: [twoFactorClient(), passkeyClient()],
});

interface NativeError {
  code?: string;
  message?: string;
  status?: number;
}

/** Turns `{ data, error }` into a value or an ApiError, like the rest of the API. */
async function unwrap<T>(
  request: Promise<{ data: T; error: null } | { data: null; error: unknown }>,
): Promise<NonNullable<T>> {
  let result;
  try {
    result = await request;
  } catch {
    throw networkError();
  }
  if (result.error || !result.data) {
    const { code, message, status = 0 } = (result.error ?? {}) as NativeError;
    throw new ApiError(
      code ?? (status === 429 ? "RATE_LIMIT_EXCEEDED" : "UNEXPECTED_ERROR"),
      message ?? "Something went wrong. Please try again.",
      status,
    );
  }
  return result.data;
}

const captchaHeader = (token: string | undefined) =>
  token ? { headers: { "x-captcha-response": token } } : undefined;

const page = (path: string) => new URL(path, window.location.origin).href;

/** Where the link of an e-mail change leads, whether or not it worked. */
const EMAIL_CHANGE_PAGE = "/confirm-email-change";

/** Without a session: a 401 is a refused sign-in, not an ended session. */
export const signIn = {
  /** True when a code is needed before the session opens. */
  async password(
    /** `rememberMe` also holds for the code that may follow. */
    credentials: { email: string; password: string; rememberMe: boolean },
    captcha?: string,
  ): Promise<boolean> {
    const result = await unwrap(
      client.signIn.email(credentials, captchaHeader(captcha)),
    );
    return "twoFactorRedirect" in result && result.twoFactorRedirect === true;
  },
  totp: (input: { code: string; trustDevice: boolean }) =>
    unwrap(client.twoFactor.verifyTotp(input)),
  recoveryCode: (input: { code: string; trustDevice: boolean }) =>
    unwrap(client.twoFactor.verifyBackupCode(input)),
  passkey: () => unwrap(client.signIn.passkey()),
  requestPasswordReset: (email: string, captcha?: string) =>
    unwrap(
      client.requestPasswordReset(
        { email, redirectTo: page("/reset-password") },
        captchaHeader(captcha),
      ),
    ),
  resetPassword: (input: { token: string; newPassword: string }) =>
    unwrap(client.resetPassword(input)),
};

/** With a session. Critical actions first ask to confirm one's identity. */
export const account = {
  signOut: () => withSession(() => unwrap(client.signOut())),
  changePassword: (input: { currentPassword: string; newPassword: string }) =>
    withSession(() => unwrap(client.changePassword(input))),
  changeEmail: (newEmail: string) =>
    withSession(() =>
      unwrap(
        client.changeEmail({ newEmail, callbackURL: page(EMAIL_CHANGE_PAGE) }),
      ),
    ),
  /** The authenticator app counts only once `confirmTotp` has succeeded. */
  enableTotp: (password: string) =>
    withSession(async () => {
      const result = await unwrap(client.twoFactor.enable({ password }));
      // The other method sends codes by e-mail, which the API does not offer.
      if (result.method !== "totp") throw new Error("Unexpected method");
      return result;
    }),
  confirmTotp: (code: string) =>
    withSession(() => unwrap(client.twoFactor.verifyTotp({ code }))),
  disableTotp: (password: string) =>
    withSession(() => unwrap(client.twoFactor.disable({ password }))),
  regenerateRecoveryCodes: (password: string) =>
    withSession(() =>
      unwrap(client.twoFactor.generateBackupCodes({ password })),
    ),
  addPasskey: (name: string) =>
    withSession(() => unwrap(client.passkey.addPasskey({ name }))),
  renamePasskey: (input: { id: string; name: string }) =>
    withSession(() => unwrap(client.passkey.updatePasskey(input))),
  deletePasskey: (id: string) =>
    withSession(() => unwrap(client.passkey.deletePasskey({ id }))),
};
