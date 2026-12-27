/**
 * Stands in for the API of the reports, which does not exist yet. It only reads: the
 * screen keeps its write buttons disabled. Delete this folder with it.
 */
import { REPORTS } from "./reports";

export const reportsApi = { list: async () => ({ data: REPORTS }) };
