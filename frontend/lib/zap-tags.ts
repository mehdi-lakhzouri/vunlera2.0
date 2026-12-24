/*
 * ZAP puts the references of a rule in one flat list of tags: standards, known
 * vulnerabilities and its own policies. Some rules have more than 400.
 */

const OWASP_WEB_2025 = [
  "Broken Access Control",
  "Security Misconfiguration",
  "Software Supply Chain Failures",
  "Cryptographic Failures",
  "Injection",
  "Insecure Design",
  "Authentication Failures",
  "Software or Data Integrity Failures",
  "Security Logging and Alerting Failures",
  "Mishandling of Exceptional Conditions",
];
const OWASP_API_2023 = [
  "Broken Object Level Authorization",
  "Broken Authentication",
  "Broken Object Property Level Authorization",
  "Unrestricted Resource Consumption",
  "Broken Function Level Authorization",
  "Unrestricted Access to Sensitive Business Flows",
  "Server Side Request Forgery",
  "Security Misconfiguration",
  "Improper Inventory Management",
  "Unsafe Consumption of APIs",
];

export interface Reference {
  label: string;
  /** Its title in the standard. */
  title?: string;
  href?: string;
}

export interface TagGroup {
  id: string;
  title: string;
  text: string;
  references: Reference[];
}

interface Family extends Omit<TagGroup, "references"> {
  pattern: RegExp;
  read: (match: RegExpExecArray) => Reference;
}

/** The most useful first. A tag goes to the first family that knows it. */
const FAMILIES: Family[] = [
  {
    id: "owasp",
    title: "OWASP Top 10, 2025",
    text: "The most critical risks for web applications.",
    pattern: /^OWASP_2025_A(\d+)$/,
    read: ([, rank]) => ({
      label: `A${rank}`,
      title: OWASP_WEB_2025[Number(rank) - 1],
    }),
  },
  {
    id: "owasp-api",
    title: "OWASP API Security Top 10, 2023",
    text: "The most critical risks for APIs.",
    pattern: /^API_2023_API(\d+)$/,
    read: ([, rank]) => ({
      label: `API${rank}`,
      title: OWASP_API_2023[Number(rank) - 1],
    }),
  },
  {
    id: "compliance",
    title: "Compliance",
    text: "Only matters if the application holds card or health data: ZAP cannot know it.",
    pattern: /^(PCI_DSS|HIPAA)$/,
    read: ([, name]) => ({
      label: name.replace("_", " "),
      title: name === "HIPAA" ? "Health data" : "Card payments",
    }),
  },
  {
    id: "testing-guide",
    title: "OWASP testing guide, 4.2",
    text: "The manual tests on the same subject.",
    pattern: /^WSTG-v42-(.+)$/,
    read: ([, id]) => ({ label: `WSTG-${id}` }),
  },
  {
    id: "behavior",
    title: "How it behaves",
    text: "What ZAP says about the rule itself.",
    pattern: /^(SYSTEMIC|TEST_TIMING|OUT_OF_BAND|CUSTOM_PAYLOADS)$/,
    read: ([, name]) => ({
      label: {
        SYSTEMIC: "Site wide",
        TEST_TIMING: "Timing",
        OUT_OF_BAND: "Out of band",
        CUSTOM_PAYLOADS: "Custom payloads",
      }[name]!,
      title: {
        SYSTEMIC: "Often the same on every page",
        TEST_TIMING: "Measures how long an answer takes",
        OUT_OF_BAND: "Waits for a call from the target",
        CUSTOM_PAYLOADS: "Accepts your own attack strings",
      }[name],
    }),
  },
  {
    id: "cwe",
    title: "Related weaknesses",
    text: "Other entries of the CWE catalog.",
    pattern: /^CWE-(\d+)$/,
    read: ([label, id]) => ({
      label,
      href: `https://cwe.mitre.org/data/definitions/${id}.html`,
    }),
  },
  {
    id: "cve",
    title: "Known vulnerabilities",
    text: "Published flaws that this rule looks for.",
    pattern: /^CVE-\d+-\d+$/,
    read: ([label]) => ({
      label,
      href: `https://www.cve.org/CVERecord?id=${label}`,
    }),
  },
  {
    id: "owasp-earlier",
    title: "Earlier editions of the OWASP Top 10",
    text: "Still asked for by some audits.",
    pattern: /^OWASP_(20\d\d)_A(\d+)$/,
    read: ([, year, rank]) => ({ label: `A${rank}:${year}` }),
  },
];

/** The policies are left out: those of this ZAP are known, and may differ. */
const IGNORED = /^POLICY_/;

export function groupTags(tags: string[], cweId?: number | null): TagGroup[] {
  const groups = new Map<string, TagGroup>();
  const others: Reference[] = [];

  for (const tag of tags.toSorted((a, b) =>
    a.localeCompare(b, "en", { numeric: true }),
  )) {
    if (IGNORED.test(tag) || tag === `CWE-${cweId}`) continue;
    const family = FAMILIES.find(({ pattern }) => pattern.test(tag));
    if (!family) {
      others.push({ label: tag });
      continue;
    }
    const { id, title, text, pattern, read } = family;
    const group = groups.get(id) ?? { id, title, text, references: [] };
    group.references.push(read(pattern.exec(tag)!));
    groups.set(id, group);
  }

  return [
    ...FAMILIES.flatMap(({ id }) => groups.get(id) ?? []),
    ...(others.length > 0
      ? [
          {
            id: "others",
            title: "Other tags",
            text: "As ZAP writes them.",
            references: others,
          },
        ]
      : []),
  ];
}
