export const KnowledgeSource = {
  CHEAT_SHEETS: 'CHEAT_SHEETS',
  CWE: 'CWE',
  TOP_10: 'TOP_10',
  API_TOP_10: 'API_TOP_10',
  ZAP_ALERTS: 'ZAP_ALERTS',
} as const;
export type KnowledgeSource = keyof typeof KnowledgeSource;

/**
 * SAME_CWE: about the same weakness. BROADER_CWE: about one that it is a case of.
 * CITED: ZAP names the document for this alert. RELATED: close in meaning, by a computation.
 */
export const KnowledgeMatch = {
  SAME_CWE: 'SAME_CWE',
  BROADER_CWE: 'BROADER_CWE',
  CITED: 'CITED',
  RELATED: 'RELATED',
} as const;
export type KnowledgeMatch = keyof typeof KnowledgeMatch;
