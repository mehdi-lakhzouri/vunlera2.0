import { z } from "zod";

/** The same limits as the API, which checks again and refuses leaked passwords. */
const PASSWORD_MIN = 12;
const PASSWORD_MAX = 128;

export const emailSchema = z
  .string()
  .trim()
  .min(1, "Email is required.")
  .max(254, "This address is too long.")
  .pipe(z.email("Enter a valid email address."));

export const newPasswordSchema = z
  .string()
  .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters.`)
  .max(PASSWORD_MAX, `Use at most ${PASSWORD_MAX} characters.`);

export const personNameSchema = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required.`)
    .max(80, `${label} must be at most 80 characters.`)
    .regex(/^[^<>\p{Cc}]*$/u, `${label} contains characters that are not allowed.`);

/** An optional free text, such as a reason. */
export const optionalText = (max: number) =>
  z.string().trim().max(max, `Use at most ${max} characters.`);

const samePassword = {
  path: ["confirmPassword"],
  message: "The passwords do not match.",
};

export const passwordsMatch = (values: {
  newPassword: string;
  confirmPassword: string;
}) => values.newPassword === values.confirmPassword;

/** A new password, typed twice. */
export const passwordPairSchema = z
  .object({ newPassword: newPasswordSchema, confirmPassword: z.string() })
  .refine(passwordsMatch, samePassword);
