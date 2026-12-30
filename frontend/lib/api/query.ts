import {
  MutationCache,
  QueryClient,
  type QueryKey,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";

import { errorMessage, isApiError } from "./errors";

/**
 * Every key of the cache. The first element names the resource, so that
 * invalidating `keys.projects` also refreshes its lists, details and members.
 */
export const keys = {
  me: ["me"],
  profile: ["profile"],
  security: ["security"],
  sessions: ["sessions"],
  users: ["users"],
  invitations: ["invitations"],
  projects: ["projects"],
  targets: ["targets"],
  authProfiles: ["auth-profiles"],
  policies: ["policies"],
  notifications: ["notifications"],
  auditLogs: ["audit-logs"],
  health: ["health"],
  ai: ["ai"],
  knowledge: ["knowledge"],
  agentActivity: ["agent-activity"],
  zap: ["zap"],
  scans: ["scans"],
  findings: ["findings"],
} as const satisfies Record<string, QueryKey>;

/** What depends on ZAP and its catalogs: which scans can run, and why not. */
export const scanReadiness: QueryKey[] = [
  [...keys.scans, "options"],
  [...keys.scans, "preview"],
];

/** Already shown by the session provider, or chosen by the user. */
const isHandled = (error: unknown): boolean =>
  isApiError(error) &&
  (error.status === 401 ||
    error.code === "SESSION_NOT_FRESH" ||
    error.code.startsWith("MFA_ENROLLMENT") ||
    error.code.startsWith("MFA_STEP_UP"));

export const createQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // Only what may work the second time.
        retry: (failures, error) =>
          failures < 2 &&
          (!isApiError(error) || error.status === 0 || error.status >= 500),
      },
    },
    mutationCache: new MutationCache({
      onSuccess: (_data, _variables, _result, { meta }) => {
        if (meta?.success) toast.success(meta.success);
      },
      onError: (error, _variables, _result, { meta }) => {
        if (!meta?.inlineError && !isHandled(error)) {
          toast.error(errorMessage(error));
        }
      },
    }),
  });

interface MutationOptions {
  invalidates?: QueryKey[];
  /** Toast shown once it worked. */
  success?: string;
  /** The form shows the error itself. */
  inlineError?: boolean;
}

declare module "@tanstack/react-query" {
  interface Register {
    mutationMeta: Pick<MutationOptions, "success" | "inlineError">;
  }
}

/** A change on the server, then a refresh of what it affects. */
export function useApiMutation<Variables = void, Result = unknown>(
  mutationFn: (variables: Variables) => Promise<Result>,
  { invalidates = [], ...meta }: MutationOptions = {},
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    meta: { ...meta },
    onSuccess: () =>
      Promise.all(
        invalidates.map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

/** The same change on several resources. One refusal does not stop the others. */
export function useBulkMutation<Item>(
  each: (item: Item) => Promise<unknown>,
  {
    invalidates,
    done,
  }: { invalidates: QueryKey[]; done: (count: number) => string },
) {
  return useApiMutation(
    async (items: Item[]) => {
      const errors: unknown[] = [];
      // One after the other: the API limits the rate of requests.
      for (const item of items) {
        try {
          await each(item);
        } catch (error) {
          errors.push(error);
        }
      }
      const worked = items.length - errors.length;
      if (worked > 0) toast.success(done(worked));
      if (errors.length > 0) {
        toast.error(`${errors.length} refused. ${errorMessage(errors[0])}`);
      }
    },
    { invalidates },
  );
}
