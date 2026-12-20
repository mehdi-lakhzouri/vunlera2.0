"use client";

import { isValidPhoneNumber } from "react-phone-number-input";
import { z } from "zod";

import type { FieldPath, FieldValues } from "react-hook-form";
import { FormField } from "@/components/forms/fields";
import { PhoneInput } from "@/components/ui/phone-input";

/** Empty, or an international number such as +33612345678. */
export const phoneSchema = z
  .string()
  .refine((value) => !value || isValidPhoneNumber(value), {
    message: "Enter a valid phone number, with its country.",
  });

export function PhoneField<T extends FieldValues>({
  name,
  ...props
}: Pick<
  React.ComponentProps<typeof FormField<T>>,
  "control" | "label" | "description"
> & { name: FieldPath<T> }) {
  return (
    <FormField {...props} name={name}>
      {({ value, ...field }) => (
        <PhoneInput
          {...field}
          value={value || undefined}
          autoComplete="tel"
          placeholder="+33 6 12 34 56 78"
        />
      )}
    </FormField>
  );
}
