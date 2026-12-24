"use client";

import * as React from "react";
import {
  Controller,
  type Control,
  type ControllerRenderProps,
  type FieldPath,
  type FieldValues,
  type Path,
  type UseFormSetError,
} from "react-hook-form";
import {
  AlertCircle,
  Eye,
  EyeOff,
  Loader2,
  type LucideIcon,
} from "lucide-react";
import { REGEXP_ONLY_DIGITS } from "input-otp";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { errorMessage, isApiError } from "@/lib/api/errors";
import { cn } from "@/lib/utils";

interface BaseProps<T extends FieldValues> {
  control: Control<T>;
  name: FieldPath<T>;
  label: React.ReactNode;
  description?: React.ReactNode;
}

interface LabelledProps<T extends FieldValues> extends BaseProps<T> {
  /** Before the label, for the eye only. */
  icon?: LucideIcon;
  /** Says whether the field may stay empty. Undefined: says nothing. */
  need?: FieldNeed;
}

export type FieldNeed = "required" | "optional";

/** Explains the marks of `need`, once per form. */
export function RequiredNote() {
  return (
    <p className="text-xs text-muted-foreground">
      <span className="text-destructive">*</span> Required
    </p>
  );
}

/** Around the label. */
interface Extras {
  /** Right after it: an `InfoTip`. */
  info?: React.ReactNode;
  /** At the other end of the line. */
  action?: React.ReactNode;
}

interface FormFieldProps<T extends FieldValues>
  extends LabelledProps<T>, Extras {
  className?: string;
  children: (
    input: ControllerRenderProps<T, FieldPath<T>> & {
      id: string;
      "aria-invalid": boolean;
      "aria-describedby": string | undefined;
      "aria-required"?: true;
    },
  ) => React.ReactNode;
}

/** Label, hint and error around one input, linked for assistive technology. */
export function FormField<T extends FieldValues>({
  control,
  name,
  icon: Icon,
  label,
  need,
  description,
  className,
  info,
  action,
  children,
}: FormFieldProps<T>) {
  const id = React.useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState: { invalid, error } }) => (
        <Field className={cn("gap-2", className)} data-invalid={invalid}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <FieldLabel htmlFor={id}>
                {Icon ? (
                  <Icon
                    className="size-3.5 text-muted-foreground"
                    aria-hidden="true"
                  />
                ) : null}
                {label}
              </FieldLabel>
              {need === "required" ? (
                <span className="text-destructive" aria-hidden="true">
                  *
                </span>
              ) : need === "optional" ? (
                <span className="text-xs text-muted-foreground">Optional</span>
              ) : null}
              {info}
            </div>
            {action}
          </div>
          {children({
            ...field,
            id,
            "aria-invalid": invalid,
            ...(need === "required" && { "aria-required": true as const }),
            "aria-describedby":
              [description && hintId, invalid && errorId]
                .filter(Boolean)
                .join(" ") || undefined,
          })}
          {description ? (
            <FieldDescription id={hintId} className="text-xs">
              {description}
            </FieldDescription>
          ) : null}
          <FieldError id={errorId}>{error?.message}</FieldError>
        </Field>
      )}
    />
  );
}

type NativeProps<C extends React.ElementType, T extends FieldValues> = Omit<
  React.ComponentProps<C>,
  keyof BaseProps<T> | "id" | "value" | "onChange"
>;

export function TextField<T extends FieldValues>({
  control,
  name,
  icon,
  label,
  need,
  description,
  info,
  className,
  ...input
}: LabelledProps<T> & Pick<Extras, "info"> & NativeProps<"input", T>) {
  return (
    <FormField {...{ control, name, icon, label, need, description, info }}>
      {(field) => (
        <Input {...input} {...field} className={cn("h-10", className)} />
      )}
    </FormField>
  );
}

export function TextareaField<T extends FieldValues>({
  control,
  name,
  icon,
  label,
  need,
  description,
  info,
  ...input
}: LabelledProps<T> & Pick<Extras, "info"> & NativeProps<"textarea", T>) {
  return (
    <FormField {...{ control, name, icon, label, need, description, info }}>
      {(field) => <Textarea {...input} {...field} />}
    </FormField>
  );
}

export function PasswordField<T extends FieldValues>({
  control,
  name,
  icon,
  label,
  need,
  description,
  info,
  action,
  className,
  ...input
}: LabelledProps<T> & Extras & NativeProps<"input", T>) {
  const [visible, setVisible] = React.useState(false);
  return (
    <FormField {...{ control, name, icon, label, need, description, info, action }}>
      {(field) => (
        <div className="relative">
          <Input
            placeholder="••••••••••••"
            {...input}
            {...field}
            type={visible ? "text" : "password"}
            className={cn("h-10 pr-11", className)}
          />
          <button
            type="button"
            onClick={() => setVisible((value) => !value)}
            aria-label={visible ? "Hide password" : "Show password"}
            aria-pressed={visible}
            aria-controls={field.id}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-2xl text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30"
          >
            {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
      )}
    </FormField>
  );
}

/** The six digits of an authenticator app. */
export function CodeField<T extends FieldValues>({
  control,
  name,
  icon,
  label,
  description,
  info,
  action,
  onComplete,
  autoFocus,
}: LabelledProps<T> &
  Extras & { onComplete?: () => void; autoFocus?: boolean }) {
  return (
    <FormField {...{ control, name, icon, label, description, info, action }}>
      {(field) => (
        <InputOTP
          {...field}
          maxLength={6}
          pattern={REGEXP_ONLY_DIGITS}
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus={autoFocus}
          onComplete={onComplete}
          containerClassName="justify-center"
        >
          <InputOTPGroup>
            {Array.from({ length: 6 }, (_, index) => (
              <InputOTPSlot
                key={index}
                index={index}
                aria-invalid={field["aria-invalid"]}
                className="size-11 text-base font-medium"
              />
            ))}
          </InputOTPGroup>
        </InputOTP>
      )}
    </FormField>
  );
}

export function SelectField<T extends FieldValues>({
  control,
  name,
  icon,
  label,
  description,
  options,
  placeholder,
  disabled,
}: LabelledProps<T> & {
  options: readonly { value: string; label: string; disabled?: boolean }[];
  placeholder?: string;
  disabled?: boolean;
}) {
  return (
    <FormField {...{ control, name, icon, label, description }}>
      {({ value, onChange, onBlur, ref, ...field }) => (
        <Select value={value} onValueChange={onChange} disabled={disabled}>
          <SelectTrigger
            ref={ref}
            onBlur={onBlur}
            id={field.id}
            aria-invalid={field["aria-invalid"]}
            aria-describedby={field["aria-describedby"]}
            className="w-full data-[size=default]:h-10"
          >
            <SelectValue placeholder={placeholder} />
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem
                key={option.value}
                value={option.value}
                disabled={option.disabled}
              >
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </FormField>
  );
}

export function CheckboxField<T extends FieldValues>({
  control,
  name,
  label,
  need,
  description,
  disabled,
}: BaseProps<T> & { need?: FieldNeed; disabled?: boolean }) {
  const id = React.useId();
  return (
    <Controller
      control={control}
      name={name}
      render={({
        field: { value, onChange, ...field },
        fieldState: { invalid, error },
      }) => (
        <Field orientation="horizontal" data-invalid={invalid}>
          <Checkbox
            {...field}
            id={id}
            disabled={disabled}
            aria-required={need === "required" || undefined}
            aria-invalid={invalid}
            aria-describedby={invalid ? `${id}-error` : undefined}
            checked={value}
            onCheckedChange={(checked) => onChange(checked === true)}
          />
          <FieldContent>
            <FieldLabel htmlFor={id} className="gap-1.5 font-normal">
              {label}
              {need === "required" ? (
                <span className="text-destructive" aria-hidden="true">
                  *
                </span>
              ) : null}
            </FieldLabel>
            {description ? (
              <FieldDescription className="text-xs">{description}</FieldDescription>
            ) : null}
            <FieldError id={`${id}-error`}>{error?.message}</FieldError>
          </FieldContent>
        </Field>
      )}
    />
  );
}

/** Why the API refused the form. `key` it with the attempt to shake again. */
export function FormAlert({ children }: { children?: React.ReactNode }) {
  if (!children) return null;
  return (
    <div
      role="alert"
      className="animate-shake flex items-start gap-2 rounded-2xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
    >
      <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}

export function SubmitButton({
  pending,
  children,
  disabled,
  ...props
}: React.ComponentProps<typeof Button> & { pending: boolean }) {
  return (
    <Button
      type="submit"
      {...props}
      disabled={disabled || pending}
      aria-busy={pending}
    >
      {pending ? (
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
      ) : null}
      {children}
    </Button>
  );
}

/** Puts what the API refused next to the fields, and the rest in `root`. */
export function showErrors<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  fields: readonly Path<T>[] = [],
  /** Fields that have another name in the API. */
  renamed: Record<string, Path<T>> = {},
): void {
  const issues = isApiError(error, "VALIDATION_ERROR") ? error.issues : [];
  let unplaced: string | undefined;
  for (const { field, messages } of issues) {
    const name = renamed[field] ?? fields.find((known) => known === field);
    if (name) setError(name, { message: messages[0] });
    else unplaced ??= messages[0];
  }
  if (unplaced || issues.length === 0) {
    setError("root", { message: unplaced ?? errorMessage(error) });
  }
}
