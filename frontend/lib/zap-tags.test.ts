import { expect, it } from "vitest";

import { groupTags } from "@/lib/zap-tags";

const read = (tags: string[], cweId?: number) =>
  groupTags(tags, cweId).map(({ id, references }) => [
    id,
    references.map(({ label }) => label),
  ]);

it("sorts the tags of a rule by standard, the most useful first", () => {
  expect(
    read(
      [
        "CVE-2021-44228",
        "OWASP_2021_A03",
        "WSTG-v42-INPV-01",
        "PCI_DSS",
        "API_2023_API8",
        "OWASP_2025_A05",
        "CWE-20",
        "SYSTEMIC",
      ],
      79,
    ),
  ).toEqual([
    ["owasp", ["A05"]],
    ["owasp-api", ["API8"]],
    ["compliance", ["PCI DSS"]],
    ["testing-guide", ["WSTG-INPV-01"]],
    ["behavior", ["Site wide"]],
    ["cwe", ["CWE-20"]],
    ["cve", ["CVE-2021-44228"]],
    ["owasp-earlier", ["A03:2021"]],
  ]);
});

it("names the risks of the current OWASP lists", () => {
  const [web, api] = groupTags(["OWASP_2025_A01", "API_2023_API10"]);
  expect(web.references[0].title).toBe("Broken Access Control");
  expect(api.references[0].title).toBe("Unsafe Consumption of APIs");
});

it("leaves out the policies and the weakness already shown, and keeps the unknown", () => {
  expect(read(["POLICY_API", "CWE-79", "SOMETHING_NEW"], 79)).toEqual([
    ["others", ["SOMETHING_NEW"]],
  ]);
  expect(read([])).toEqual([]);
});
