import { Braces, Play, Swords } from "lucide-react"

import type { Confirmation } from "@/components/shared/confirm-dialog"
import type { ScanItem } from "@/lib/api/models"
import { attacks } from "@/lib/scan-settings"

/** An attack, or calls that may change the data of the application. */
export const isRisky = ({ type, apiImport }: Pick<ScanItem, "type" | "apiImport">) =>
  attacks(type) || !!apiImport?.allowWrites

/** Before ZAP sends anything. What may harm has to be held, not only pressed. */
export function beforeStart({
  name,
  type,
  apiImport,
}: Pick<ScanItem, "name" | "type" | "apiImport">): Omit<Confirmation, "onConfirm"> {
  if (attacks(type)) {
    return {
      icon: Swords,
      title: `Attack with ${name}?`,
      description:
        "ZAP will try to break the application. It can create, change or delete its data, send messages, and slow it down. The scope and the testing period are checked again first.",
      confirmLabel: "Start the attack",
      destructive: true,
    }
  }
  if (apiImport?.allowWrites) {
    return {
      icon: Braces,
      title: `Call the whole API with ${name}?`,
      description:
        "ZAP will also call the operations that create, change or delete data, with values of its own. The scope and the testing period are checked again first.",
      confirmLabel: "Start scan",
      destructive: true,
    }
  }
  return {
    icon: Play,
    title: `Start ${name}?`,
    description:
      "ZAP sends requests to the application until the scan ends or you stop it. The scope and the testing period are checked again first.",
    confirmLabel: "Start scan",
  }
}
