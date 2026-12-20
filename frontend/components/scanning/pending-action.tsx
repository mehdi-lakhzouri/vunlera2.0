import type * as React from "react";

import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";

/** A button whose action needs the scanning API, which does not exist yet. */
export function PendingAction(
  props: Omit<React.ComponentProps<typeof Button>, "disabled" | "onClick">,
) {
  return <Button type="button" {...props} disabled />;
}

/** The same, in a menu. */
export function PendingMenuItem(
  props: Omit<
    React.ComponentProps<typeof DropdownMenuItem>,
    "disabled" | "onClick" | "onSelect"
  >,
) {
  return <DropdownMenuItem {...props} disabled />;
}
