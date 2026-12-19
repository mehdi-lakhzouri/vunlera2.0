const SLUG_MAX_LENGTH = 180;

/** "Évaluation n°3 / API" → "evaluation-n-3-api". Null without any letter. */
export const slugify = (name: string): string | null =>
  name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, SLUG_MAX_LENGTH)
    .replace(/^-+|-+$/g, '') || null;
