import { Play, Swords } from "lucide-react"

import type { Confirmation } from "@/components/shared/confirm-dialog"
import type { ScanItem } from "@/lib/api/models"
import { attacks } from "@/lib/scan-settings"

/** Before ZAP sends anything. An attack has to be held, not only pressed. */
export const beforeStart = ({
  name,
  type,
}: Pick<ScanItem, "name" | "type">): Omit<Confirmation, "onConfirm"> =>
  attacks(type)
    ? {
        icon: Swords,
        title: `Attack with ${name}?`,
        description:
          "ZAP will try to break the application. It can create, change or delete its data, send messages, and slow it down. The scope and the testing period are checked again first.",
        confirmLabel: "Start the attack",
        destructive: true,
      }
    : {
        icon: Play,
        title: `Start ${name}?`,
        description:
          "ZAP sends requests to the application until the scan ends or you stop it. The scope and the testing period are checked again first.",
        confirmLabel: "Start scan",
      }
