"use client";

import * as React from "react";
import { notificationsApi } from "@/lib/api/endpoints";
import { useAuth } from "@/lib/auth/auth-context";

interface NotificationsContextValue {
  /** Unread notification count for the dashboard bell. */
  unreadCount: number;
  /** Refetches the unread count (call after any read/delete mutation). */
  refresh: () => Promise<void>;
}

const NotificationsContext =
  React.createContext<NotificationsContextValue | null>(null);

/** Poll interval for the unread count. Websockets are out of scope for Sprint 2. */
const POLL_INTERVAL_MS = 45_000;

export function NotificationsProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { status } = useAuth();
  const [unreadCount, setUnreadCount] = React.useState(0);

  const refresh = React.useCallback(async () => {
    try {
      const { data } = await notificationsApi.unreadCount();
      setUnreadCount(data.count);
    } catch {
      // Ignore — unauthenticated or transient network error.
    }
  }, []);

  React.useEffect(() => {
    if (status !== "authenticated") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setUnreadCount(0);
      return;
    }
    void refresh();
    const interval = setInterval(() => void refresh(), POLL_INTERVAL_MS);
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [status, refresh]);

  const value = React.useMemo(
    () => ({ unreadCount, refresh }),
    [unreadCount, refresh],
  );

  return (
    <NotificationsContext.Provider value={value}>
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications(): NotificationsContextValue {
  const ctx = React.useContext(NotificationsContext);
  if (!ctx) {
    throw new Error(
      "useNotifications must be used within <NotificationsProvider>",
    );
  }
  return ctx;
}
