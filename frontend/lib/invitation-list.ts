import type { GlobalRole } from "@/lib/api/models";
import { GLOBAL_ROLES } from "@/lib/auth/permissions";
import { emailSchema } from "@/lib/validation";

export const MAX_INVITATIONS = 50;

export interface InvitationEntry {
  email: string;
  role: GlobalRole;
}

const asRole = (word: string) =>
  GLOBAL_ROLES.find((role) => role === word.toUpperCase());

/**
 * Reads addresses separated by anything, each one optionally followed by its
 * role: pasted lists and `email,role` CSV files both work.
 */
export function parseInvitations(
  text: string,
  defaultRole: GlobalRole,
): { entries: InvitationEntry[]; invalid: string[] } {
  const entries = new Map<string, InvitationEntry>();
  const invalid: string[] = [];
  let last: InvitationEntry | undefined;

  const words = text.split(/[\s,;"<>]+/).filter(Boolean);
  const headed =
    words[0]?.toLowerCase() === "email" && words[1]?.toLowerCase() === "role";

  for (const word of headed ? words.slice(2) : words) {
    const role = asRole(word);
    if (role && last) {
      last.role = role;
      last = undefined;
      continue;
    }
    const email = emailSchema.safeParse(word.toLowerCase());
    if (email.success) {
      last = { email: email.data, role: defaultRole };
      if (!entries.has(last.email)) entries.set(last.email, last);
    } else {
      last = undefined;
      invalid.push(word);
    }
  }
  return { entries: [...entries.values()], invalid };
}
