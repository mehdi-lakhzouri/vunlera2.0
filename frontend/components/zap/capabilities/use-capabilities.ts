import {
  CAPABILITIES,
  STAGES,
  stageOf,
  type CapabilityMeta,
} from "@/components/zap/capabilities/capability-meta";
import type { ZapCapabilityName } from "@/lib/api/models";
import { useZapCapabilities, useZapSummary } from "@/lib/api/zap";
import { useSession } from "@/lib/auth/session";

export interface Capability extends CapabilityMeta {
  name: ZapCapabilityName;
  available: boolean;
  /** Only administrators know. */
  missingAddOns?: string[];
}

/** What this ZAP can do, in the order of a test. Nothing until it was checked. */
export function useCapabilities() {
  const canManage = useSession().can("zap:manage");
  const all = useZapCapabilities(canManage);
  const summary = useZapSummary();
  const { data, error, refetch } = canManage ? all : summary;

  const known: Omit<Capability, keyof CapabilityMeta>[] = data?.capabilities ?? [];
  // Without any, the add-ons of ZAP were not read yet.
  const capabilities = known.some(({ available }) => available)
    ? STAGES.flatMap(({ id }) =>
        known
          .filter(({ name }) => stageOf(name).id === id)
          .map((capability) => ({
            ...CAPABILITIES[capability.name],
            ...capability,
          })),
      )
    : [];

  return { capabilities, loading: !data && !error, error, refetch };
}
