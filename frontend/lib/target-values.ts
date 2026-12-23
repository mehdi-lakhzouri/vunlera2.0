import { z } from "zod";

import type { Target, TargetEnvironment } from "@/lib/api/models";
import {
  readAddress,
  scopeProblem,
  scopeProblemText,
  smallestScope,
} from "@/lib/target-scope";

/** The same limits as the API. */
const MAX_ORIGINS = 50;
const MAX_PATHS = 200;

/** From the least to the most sensitive. */
export const ENVIRONMENTS = [
  "LOCAL",
  "LAB",
  "DEVELOPMENT",
  "STAGING",
  "PREPRODUCTION",
  "PRODUCTION",
] as const satisfies readonly TargetEnvironment[];

const paths = z
  .array(z.string())
  .max(MAX_PATHS, `Use at most ${MAX_PATHS} paths.`);

export const targetSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Name is required.")
      .max(150, "Use at most 150 characters."),
    baseUrl: z
      .string()
      .trim()
      .min(1, "Address is required.")
      .max(2048, "Use at most 2048 characters.")
      .refine((value) => value === "" || readAddress(value), {
        message:
          "Enter an http:// or https:// address, without query or credentials.",
      }),
    environment: z.enum(ENVIRONMENTS),
    description: z.string().trim().max(5000, "Use at most 5000 characters."),
    /** ADDRESS: the address and below. CUSTOM: the three lists that follow. */
    scopeMode: z.enum(["ADDRESS", "CUSTOM"]),
    /** Besides the target's own, which is always in the scope. */
    otherOrigins: z
      .array(z.string())
      .max(MAX_ORIGINS - 1, `Use at most ${MAX_ORIGINS - 1} other addresses.`),
    includePaths: paths,
    excludePaths: paths,
  })
  .superRefine((values, context) => {
    if (values.scopeMode === "ADDRESS") return;
    const address = readAddress(values.baseUrl);
    const problem = address && scopeProblem(values, address.path);
    if (values.includePaths.length === 0 || problem) {
      context.addIssue({
        code: "custom",
        path: ["includePaths"],
        message: problem
          ? scopeProblemText(problem, address.path)
          : "Include at least one path. Use / for everything.",
      });
    }
  });

export type TargetValues = z.infer<typeof targetSchema>;

const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((value) => b.includes(value));

export function toTargetValues(target?: Target): TargetValues {
  const address = target && readAddress(target.baseUrl);
  const smallest = address ? smallestScope(address) : undefined;
  const scope = target?.scope;
  const isSmallest =
    !scope ||
    (!!smallest &&
      sameList(scope.allowedOrigins, smallest.allowedOrigins) &&
      sameList(scope.includePaths, smallest.includePaths) &&
      scope.excludePaths.length === 0);
  return {
    name: target?.name ?? "",
    baseUrl: target?.baseUrl ?? "",
    environment: target?.environment ?? "STAGING",
    description: target?.description ?? "",
    scopeMode: isSmallest ? "ADDRESS" : "CUSTOM",
    otherOrigins:
      scope?.allowedOrigins.filter((origin) => origin !== address?.origin) ?? [],
    includePaths: scope?.includePaths ?? [],
    excludePaths: scope?.excludePaths ?? [],
  };
}

/** The scope goes whole: the API would keep the old one if it were left out. */
export function toTargetBody({
  name,
  baseUrl,
  environment,
  description,
  scopeMode,
  otherOrigins,
  includePaths,
  excludePaths,
}: TargetValues) {
  const address = readAddress(baseUrl);
  if (!address) throw new Error("The address was not validated.");
  return {
    name,
    baseUrl,
    environment,
    description: description || null,
    scope:
      scopeMode === "ADDRESS"
        ? smallestScope(address)
        : {
            allowedOrigins: [address.origin, ...otherOrigins],
            includePaths,
            excludePaths,
          },
  };
}
