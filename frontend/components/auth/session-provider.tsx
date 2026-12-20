"use client";

import * as React from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { toast } from "sonner";

import { ReauthenticationDialog } from "@/components/auth/reauthentication-dialog";
import { listenToSession } from "@/lib/api/http";
import { createQueryClient, keys } from "@/lib/api/query";

/** The cache of the API, and what happens when the session changes under it. */
export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [queryClient] = React.useState(createQueryClient);
  const [asking, setAsking] = React.useState(false);
  const waiting = React.useRef<((confirmed: boolean) => void)[]>([]);

  React.useEffect(
    () =>
      listenToSession({
        reauthenticate: () =>
          new Promise((resolve) => {
            waiting.current.push(resolve);
            setAsking(true);
          }),
        ended: () => {
          const wasSignedIn = !!queryClient.getQueryData(keys.me);
          queryClient.setQueryData(keys.me, null);
          queryClient.removeQueries({
            predicate: ({ queryKey }) => queryKey[0] !== keys.me[0],
            type: "inactive",
          });
          if (wasSignedIn) {
            toast.error("Your session has ended. Sign in again.");
          }
        },
        mfaPending: () =>
          void queryClient.invalidateQueries({ queryKey: keys.me }),
      }),
    [queryClient],
  );

  const close = (confirmed: boolean) => {
    setAsking(false);
    waiting.current.splice(0).forEach((resolve) => resolve(confirmed));
  };

  return (
    <QueryClientProvider client={queryClient}>
      {children}
      <ReauthenticationDialog open={asking} onClose={close} />
    </QueryClientProvider>
  );
}
