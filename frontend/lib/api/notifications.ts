import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { useIsActive } from "@/hooks/use-is-active";
import { call, callData, http } from "./http";
import type { QueryOf } from "./models";
import { keys, useApiMutation } from "./query";

export type NotificationFilters = QueryOf<"NotificationsController_list_v1">;

export const useNotifications = (query: NotificationFilters, enabled = true) =>
  useQuery({
    queryKey: [...keys.notifications, "list", query],
    queryFn: ({ signal }) =>
      call(() =>
        http.GET("/api/v1/notifications", { params: { query }, signal }),
      ),
    placeholderData: keepPreviousData,
    enabled,
  });

const POLL_INTERVAL_MS = 60_000;

/**
 * There is no push. Every request postpones the idle timeout of the session, so
 * polling stops as soon as nobody uses the page: it must not keep alive the
 * session of someone who walked away.
 */
export const useUnreadCount = () => {
  const active = useIsActive();
  return useQuery({
    queryKey: [...keys.notifications, "unread-count"],
    queryFn: () =>
      callData(() => http.GET("/api/v1/notifications/unread-count")),
    select: ({ count }) => count,
    refetchInterval: active ? POLL_INTERVAL_MS : false,
  });
};

export const useMarkNotificationRead = () =>
  useApiMutation(
    (id: string) =>
      callData(() =>
        http.POST("/api/v1/notifications/{id}/read", {
          params: { path: { id } },
        }),
      ),
    { invalidates: [keys.notifications] },
  );

export const useMarkAllNotificationsRead = () =>
  useApiMutation(
    () => callData(() => http.POST("/api/v1/notifications/read-all")),
    { invalidates: [keys.notifications], success: "All caught up." },
  );
