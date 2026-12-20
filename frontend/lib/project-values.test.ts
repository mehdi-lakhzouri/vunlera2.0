import { describe, expect, it } from "vitest";

import type { Project } from "@/lib/api/models";
import {
  parseTags,
  projectSchema,
  toProjectBody,
  toProjectValues,
} from "./project-values";

const values = { ...toProjectValues(), name: "Audit" };

const messageFor = (input: object, field: string) =>
  projectSchema
    .safeParse({ ...values, ...input })
    .error?.issues.find(({ path }) => path[0] === field)?.message;

describe("project form", () => {
  it("normalises tags like the API", () => {
    expect(parseTags(" Web, api ,,WEB")).toEqual(["web", "api"]);
    expect(messageFor({ tags: "web, <script>" }, "tags")).toContain("<script>");
  });

  it("wants both ends of the testing period, in order", () => {
    expect(messageFor({ startsOn: "2027-01-10" }, "endsOn")).toBeDefined();
    expect(
      messageFor({ startsOn: "2027-01-10", endsOn: "2027-01-09" }, "endsOn"),
    ).toBeDefined();
    expect(
      projectSchema.safeParse({
        ...values,
        startsOn: "2027-01-10",
        endsOn: "2027-01-10",
      }).success,
    ).toBe(true);
  });

  it("sends whole days, and gives the same days back", () => {
    const period = { startsOn: "2027-01-10", endsOn: "2027-01-12" };
    const body = toProjectBody({ ...values, ...period });
    expect(Date.parse(body.engagementEndsAt!)).toBe(
      Date.parse(body.engagementStartsAt!) + 3 * 86_400_000 - 1,
    );
    expect(toProjectValues(body as unknown as Project)).toMatchObject(period);
  });

  it("clears what was emptied instead of sending an empty text", () => {
    expect(toProjectBody(values)).toMatchObject({
      description: null,
      authorizationReference: null,
      engagementStartsAt: null,
      engagementEndsAt: null,
    });
  });
});
