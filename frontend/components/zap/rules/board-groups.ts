import type { LucideIcon } from "lucide-react";

import { RULE_TYPES } from "@/components/zap/rules/rule-meta";
import { MATURITIES, RISK_LEVELS } from "@/components/zap/zap-meta";
import type { ZapRuleItem, ZapRuleType } from "@/lib/api/models";
import { humanize } from "@/lib/utils";

/** What the columns of the board can stand for. */
export const GROUPINGS = {
  risk: "Risk",
  type: "Type",
  maturity: "Maturity",
  addOn: "Add-on",
} as const;

export type Grouping = keyof typeof GROUPINGS;

interface Group {
  id: string;
  label: string;
  /** One line under the name of a column. */
  meaning?: string;
  color?: string;
  tint?: string;
  icon?: LucideIcon;
  holds: (rule: ZapRuleItem) => boolean;
}

export type RuleGroup = Group & { rules: ZapRuleItem[] };

const BY_RISK: Group[] = RISK_LEVELS.map(({ risk, ...level }) => ({
  ...level,
  id: risk ?? "none",
  holds: (rule) => rule.risk === risk,
}));

const TYPE_MEANINGS: Record<ZapRuleType, string> = {
  ACTIVE: "Found by attacking the target.",
  PASSIVE: "Found by reading the traffic.",
};
const BY_TYPE: Group[] = (["ACTIVE", "PASSIVE"] as const).map((type) => ({
  id: type,
  label: humanize(type),
  meaning: TYPE_MEANINGS[type],
  icon: RULE_TYPES[type].icon,
  holds: ({ ruleType }) => ruleType === type,
}));

const BY_MATURITY: Group[] = Object.entries(MATURITIES).map(([id, meaning]) => ({
  id,
  label: humanize(id),
  meaning,
  holds: ({ maturity }) => maturity === id,
}));

const natural = new Intl.Collator("en", { numeric: true }).compare;

/** Of what ZAP leaves empty. */
const notGiven = (holds: Group["holds"]): Group => ({
  id: "none",
  label: "Not given",
  holds,
});

function groupsOf(rules: ZapRuleItem[], grouping: Grouping): Group[] {
  switch (grouping) {
    case "risk":
      return BY_RISK;
    case "type":
      return BY_TYPE;
    case "maturity":
      return rules.some(({ maturity }) => !maturity)
        ? [...BY_MATURITY, notGiven(({ maturity }) => !maturity)]
        : BY_MATURITY;
    case "addOn":
      return [
        ...[...new Set(rules.flatMap(({ addOnId }) => addOnId ?? []))]
          .sort(natural)
          .map((id) => ({
            id,
            label: id,
            holds: ({ addOnId }: ZapRuleItem) => addOnId === id,
          })),
        ...(rules.some(({ addOnId }) => !addOnId)
          ? [notGiven(({ addOnId }) => !addOnId)]
          : []),
      ];
  }
}

const fill = (groups: Group[], rules: ZapRuleItem[]): RuleGroup[] =>
  groups.map((group) => ({ ...group, rules: rules.filter(group.holds) }));

/** The empty ones stay, so that a filter does not move the others. */
export const columnsOf = (rules: ZapRuleItem[], grouping: Grouping) =>
  fill(groupsOf(rules, grouping), rules);

/** What a column is cut into: the risks, or the types when it is a risk. */
export const lanesOf = (rules: ZapRuleItem[], grouping: Grouping) =>
  fill(grouping === "risk" ? BY_TYPE : BY_RISK, rules).filter(
    (lane) => lane.rules.length > 0,
  );

/** The alerts of one scan rule: one card, whatever their number. */
export function stacksOf(rules: ZapRuleItem[]): ZapRuleItem[][] {
  const stacks = new Map<number, ZapRuleItem[]>();
  for (const rule of rules) {
    stacks.set(rule.pluginId, [...(stacks.get(rule.pluginId) ?? []), rule]);
  }
  return [...stacks.values()]
    .map((stack) => stack.sort((a, b) => natural(a.alertRef, b.alertRef)))
    .sort((a, b) => natural(stackName(a), stackName(b)));
}

export const stackName = ([first, ...others]: ZapRuleItem[]) =>
  others.length > 0 ? first.pluginName : first.name;

/** What sets an alert apart in its stack: "Hash Disclosure - MD5 Crypt" is "MD5 Crypt". */
export function shortName({ name, pluginName }: ZapRuleItem) {
  if (!name.startsWith(pluginName)) return name;
  const rest = name
    .slice(pluginName.length)
    .replace(/^[\s:–-]+/, "")
    .replace(/^\((.*)\)$/, "$1");
  return rest || undefined;
}
