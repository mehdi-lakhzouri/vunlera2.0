import { describe, expect, it } from "vitest";

import { parseInvitations } from "./invitation-list";

describe("parseInvitations", () => {
  it("reads a pasted list, whatever separates the addresses", () => {
    const { entries, invalid } = parseInvitations(
      "Ann@Example.com; bob@example.com,\ncleo@example.com",
      "VIEWER",
    );
    expect(entries).toEqual([
      { email: "ann@example.com", role: "VIEWER" },
      { email: "bob@example.com", role: "VIEWER" },
      { email: "cleo@example.com", role: "VIEWER" },
    ]);
    expect(invalid).toEqual([]);
  });

  it("reads a CSV file with its header, and a role per line", () => {
    const { entries } = parseInvitations(
      "email,role\r\nann@example.com,admin\r\nbob@example.com\r\n",
      "PENTESTER",
    );
    expect(entries).toEqual([
      { email: "ann@example.com", role: "ADMIN" },
      { email: "bob@example.com", role: "PENTESTER" },
    ]);
  });

  it("keeps the first of two identical addresses", () => {
    const { entries } = parseInvitations(
      "ann@example.com ADMIN ANN@example.com VIEWER",
      "PENTESTER",
    );
    expect(entries).toEqual([{ email: "ann@example.com", role: "ADMIN" }]);
  });

  it("reports what is neither an address nor a role", () => {
    const { entries, invalid } = parseInvitations(
      "ann@example.com,OWNER bob@",
      "VIEWER",
    );
    expect(entries).toHaveLength(1);
    expect(invalid).toEqual(["OWNER", "bob@"]);
  });
});
