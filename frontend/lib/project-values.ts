import { z } from "zod";

import type { Project } from "@/lib/api/models";
import { endOfDay, startOfDay } from "@/lib/utils";

/** The same limits as the API. */
const MAX_TAGS = 20;
const TAG = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,39}$/u;

export const EDITABLE_STATUSES = ["DRAFT", "ACTIVE"] as const;
export const VISIBILITIES = ["PRIVATE", "INTERNAL"] as const;
export const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;

export const parseTags = (text: string): string[] => [
  ...new Set(
    text
      .split(",")
      .map((tag) => tag.trim().toLowerCase())
      .filter(Boolean),
  ),
];

export const projectSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Name is required.")
      .max(150, "Use at most 150 characters."),
    description: z.string().trim().max(5000, "Use at most 5000 characters."),
    status: z.enum(EDITABLE_STATUSES),
    visibility: z.enum(VISIBILITIES),
    priority: z.enum(PRIORITIES),
    tags: z.string().superRefine((text, context) => {
      const tags = parseTags(text);
      const malformed = tags.find((tag) => !TAG.test(tag));
      if (malformed) {
        context.addIssue({
          code: "custom",
          message: `“${malformed}” is too long or contains characters that are not allowed.`,
        });
      } else if (tags.length > MAX_TAGS) {
        context.addIssue({
          code: "custom",
          message: `Use at most ${MAX_TAGS} tags.`,
        });
      }
    }),
    startsOn: z.string(),
    endsOn: z.string(),
    authorizationReference: z
      .string()
      .trim()
      .max(255, "Use at most 255 characters."),
  })
  .superRefine(({ startsOn, endsOn }, context) => {
    if (!!startsOn !== !!endsOn) {
      context.addIssue({
        code: "custom",
        path: [startsOn ? "endsOn" : "startsOn"],
        message: "A testing period needs a start and an end.",
      });
    } else if (startsOn > endsOn) {
      context.addIssue({
        code: "custom",
        path: ["endsOn"],
        message: "The period ends before it starts.",
      });
    }
  });

export type ProjectValues = z.infer<typeof projectSchema>;

/** `2026-12-31`, in the time zone of the browser. */
const toDay = (iso: string | null): string => {
  if (!iso) return "";
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

export const toProjectValues = (project?: Project): ProjectValues => ({
  name: project?.name ?? "",
  description: project?.description ?? "",
  status: project?.status === "ACTIVE" ? "ACTIVE" : "DRAFT",
  visibility: project?.visibility ?? "PRIVATE",
  priority: project?.priority ?? "MEDIUM",
  tags: project?.tags.join(", ") ?? "",
  startsOn: toDay(project?.engagementStartsAt ?? null),
  endsOn: toDay(project?.engagementEndsAt ?? null),
  authorizationReference: project?.authorizationReference ?? "",
});

export const toProjectBody = ({
  tags,
  startsOn,
  endsOn,
  description,
  authorizationReference,
  ...values
}: ProjectValues) => ({
  ...values,
  description: description || null,
  tags: parseTags(tags),
  engagementStartsAt: startsOn ? startOfDay(startsOn) : null,
  engagementEndsAt: endsOn ? endOfDay(endsOn) : null,
  authorizationReference: authorizationReference || null,
});
