import { useRouter } from "next/navigation";
import { ArrowUpRight, BookOpen, Copy, Eye } from "lucide-react";
import { toast } from "sonner";

import type { Action } from "@/components/shared/actions-menu";

/** What can be done with an entry that is only read: the same in every view. */
export function useCatalogActions() {
  const router = useRouter();

  return ({
    href,
    copy,
    documentationUrl,
    onOpen,
  }: {
    /** Its whole page. */
    href: string;
    copy: { label: string; value: string };
    documentationUrl?: string | null;
    /** Its panel. Left out where it is already open. */
    onOpen?: () => void;
  }): Action[] => [
    ...(onOpen
      ? [{ label: "View details", icon: Eye, shortcut: "V", onSelect: onOpen }]
      : []),
    {
      label: "See in full page",
      icon: ArrowUpRight,
      shortcut: "F",
      onSelect: () => router.push(href),
    },
    ...(documentationUrl
      ? [
          {
            label: "Official documentation",
            icon: BookOpen,
            shortcut: "D",
            onSelect: () =>
              void window.open(documentationUrl, "_blank", "noreferrer"),
          },
        ]
      : []),
    {
      label: copy.label,
      icon: Copy,
      shortcut: "C",
      onSelect: () =>
        void navigator.clipboard
          .writeText(copy.value)
          .then(() => toast.success("Copied.")),
    },
  ];
}
