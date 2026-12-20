import { z } from "zod";

import type { Project } from "@/lib/api/models";
import { endOfDay, startOfDay, toDay } from "@/lib/utils";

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

export const projectSchema = z.object({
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
  /** Days such as "2026-12-31", both included. */
  period: z.object({ startsOn: z.string(), endsOn: z.string() }).nullable(),
  authorizationReference: z
    .string()
    .trim()
    .max(255, "Use at most 255 characters."),
});

export type ProjectValues = z.infer<typeof projectSchema>;

export type Period = NonNullable<ProjectValues["period"]>;

export const toProjectValues = (project?: Project): ProjectValues => ({
  name: project?.name ?? "",
  description: project?.description ?? "",
  status: project?.status === "ACTIVE" ? "ACTIVE" : "DRAFT",
  visibility: project?.visibility ?? "PRIVATE",
  priority: project?.priority ?? "MEDIUM",
  tags: project?.tags.join(", ") ?? "",
  period:
    project?.engagementStartsAt && project.engagementEndsAt
      ? {
          startsOn: toDay(new Date(project.engagementStartsAt)),
          endsOn: toDay(new Date(project.engagementEndsAt)),
        }
      : null,
  authorizationReference: project?.authorizationReference ?? "",
});

export const toProjectBody = ({
  tags,
  period,
  description,
  authorizationReference,
  ...values
}: ProjectValues) => ({
  ...values,
  description: description || null,
  tags: parseTags(tags),
  engagementStartsAt: period ? startOfDay(period.startsOn) : null,
  engagementEndsAt: period ? endOfDay(period.endsOn) : null,
  authorizationReference: authorizationReference || null,
});
