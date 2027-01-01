import { keepPreviousData, useQuery } from "@tanstack/react-query";

import type { TargetPlace } from "./auth-profiles";
import { call, callData, http } from "./http";
import type { BodyOf, QueryOf, Scan, ScanStatus } from "./models";
import { keys, useApiMutation } from "./query";

export type ScanFilters = QueryOf<"ScanSearchController_search_v1">;
export type ScanBody = BodyOf<"ScansController_create_v1">;
type ResourceFilters = QueryOf<"ScanRunsController_resources_v1">;
type AlertFilters = QueryOf<"ScanRunsController_alerts_v1">;

/** Scans belong to a target, which is only reached through its project. */
export interface ScanPath extends TargetPlace {
  id: string;
}

const SCANS = "/api/v1/projects/{projectId}/targets/{targetId}/scans" as const;
const SCAN = `${SCANS}/{id}` as const;

const inTarget = ({ projectId, targetId }: TargetPlace) => ({
  path: { projectId, targetId },
});
/** A whole scan can be given: only its address goes in the path. */
const at = ({ projectId, targetId, id }: ScanPath) => ({
  params: { path: { projectId, targetId, id } },
});

const POLL_MS = 2_000;

/** From the start to the end: nothing else changes without a user. */
export const ACTIVE_STATUSES: readonly ScanStatus[] = [
  "QUEUED",
  "RUNNING",
  "CANCEL_REQUESTED",
];

export const isActive = (scan: { status: ScanStatus } | undefined): boolean =>
  !!scan && ACTIVE_STATUSES.includes(scan.status);

const ANALYSIS_STARTS_WITHIN_MS = 60_000;

/** Its analyses start just after its end, and not with it. */
export const awaitsAnalysis = ({
  status,
  autoAnalysis,
  summary,
  finishedAt,
}: Pick<Scan, "status" | "autoAnalysis" | "summary" | "finishedAt">): boolean =>
  status === "COMPLETED" &&
  !!autoAnalysis &&
  !summary?.analysis &&
  !!finishedAt &&
  Date.now() - Date.parse(finishedAt) < ANALYSIS_STARTS_WITHIN_MS;

/** Somebody else may fix what blocks a type: whoever waits for it sees it change. */
const BLOCKED_POLL_MS = 30_000;

/** The types and what blocks them, the presets and the limits. */
export const useScanOptions = () =>
  useQuery({
    queryKey: [...keys.scans, "options"],
    queryFn: () => callData(() => http.GET("/api/v1/scan-options")),
    refetchInterval: ({ state }) =>
      state.data?.types.some(({ blocker }) => blocker) && BLOCKED_POLL_MS,
  });

export const useScans = (query: ScanFilters, enabled = true) =>
  useQuery({
    queryKey: [...keys.scans, "list", query],
    queryFn: ({ signal }) =>
      call(() => http.GET("/api/v1/scans", { params: { query }, signal })),
    placeholderData: keepPreviousData,
    enabled,
    refetchInterval: ({ state }) => state.data?.data.some(isActive) && POLL_MS,
  });

/**
 * How many scans are in one of these statuses. `active` is in the key: the end of
 * a scan moves it from one count to another.
 */
export const useScanCount = (status: ScanStatus[], active = 0) =>
  useQuery({
    queryKey: [...keys.scans, "count", status, active],
    queryFn: async ({ signal }) => {
      const { meta } = await call(() =>
        http.GET("/api/v1/scans", {
          params: { query: { status, limit: 1 } },
          signal,
        }),
      );
      return meta.pagination?.total ?? 0;
    },
    placeholderData: keepPreviousData,
  });

export const useScan = (path: ScanPath, enabled = true) =>
  useQuery({
    queryKey: [...keys.scans, "detail", path.id],
    queryFn: () => callData(() => http.GET(SCAN, at(path))),
    enabled,
    refetchInterval: ({ state: { data } }) =>
      !!data && (isActive(data) || awaitsAnalysis(data)) && POLL_MS,
  });

/** What a scan would do, and what prevents it. Saves nothing. */
export const useScanPreview = (
  place: TargetPlace | undefined,
  body: Omit<ScanBody, "name">,
) =>
  useQuery({
    queryKey: [...keys.scans, "preview", place?.targetId, body],
    queryFn: ({ signal }) =>
      callData(() =>
        http.POST(`${SCANS}/preview`, {
          params: inTarget(place!),
          body,
          signal,
        }),
      ),
    enabled: !!place,
    // The scope, the testing period and ZAP change without this page.
    staleTime: 0,
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[2] === place?.targetId ? previous : undefined,
  });

/*
 * The results are stored at the end of a scan. `status` is in their keys, so that
 * the end of a scan refreshes them.
 */
type Finished = ScanPath & { status: ScanStatus };

const results = ({ id, status }: Finished) =>
  [...keys.scans, "results", id, status] as const;

export const useScanResources = (scan: Finished, query: ResourceFilters) =>
  useQuery({
    queryKey: [...results(scan), "resources", query],
    queryFn: ({ signal }) =>
      call(() =>
        http.GET(`${SCAN}/resources`, {
          params: { ...at(scan).params, query },
          signal,
        }),
      ),
    placeholderData: keepPreviousData,
  });

/** One level of the tree. No parent: the sites. */
export const useScanSiteTree = (
  scan: Finished,
  parent?: string,
  enabled = true,
) =>
  useQuery({
    queryKey: [...results(scan), "site-tree", parent],
    queryFn: () =>
      callData(() =>
        http.GET(`${SCAN}/site-tree`, {
          params: { ...at(scan).params, query: { parent } },
        }),
      ),
    enabled,
  });

export const useScanAlerts = (scan: Finished, query: AlertFilters) =>
  useQuery({
    queryKey: [...results(scan), "alerts", query],
    queryFn: ({ signal }) =>
      call(() =>
        http.GET(`${SCAN}/alerts`, {
          params: { ...at(scan).params, query },
          signal,
        }),
      ),
    placeholderData: keepPreviousData,
  });

const onScans = { invalidates: [keys.scans] };

/** The wizard says itself what happened, once every step of a save is done. */
const quietly = { ...onScans, inlineError: true };

export const useCreateScan = () =>
  useApiMutation(
    ({ place, body }: { place: TargetPlace; body: ScanBody }) =>
      callData(() => http.POST(SCANS, { params: inTarget(place), body })),
    quietly,
  );

/** The report of a ZAP that ran elsewhere. */
export const useImportScan = () =>
  useApiMutation(
    ({ place, name, report }: { place: TargetPlace; name: string; report: File }) =>
      callData(() =>
        http.POST(`${SCANS}/import`, {
          params: inTarget(place),
          // The schema has no type for a file.
          body: { name, report: "" },
          bodySerializer: () => {
            const form = new FormData();
            form.append("name", name);
            form.append("report", report);
            return form;
          },
        }),
      ),
    { ...quietly, invalidates: [keys.scans, keys.findings] },
  );

/** The file that describes an API, for the scans of this target. */
export const useAddApiDescription = () =>
  useApiMutation(
    ({
      place,
      format,
      file,
    }: {
      place: TargetPlace;
      format: "OPENAPI" | "SOAP";
      file: File;
    }) =>
      callData(() =>
        http.POST(`${SCANS}/api-descriptions`, {
          params: inTarget(place),
          body: { format, file: "" },
          bodySerializer: () => {
            const form = new FormData();
            form.append("format", format);
            form.append("file", file);
            return form;
          },
        }),
      ),
    { inlineError: true },
  );

export const useUpdateScan = () =>
  useApiMutation(
    ({
      path,
      body,
    }: {
      path: ScanPath;
      body: BodyOf<"ScansController_update_v1">;
    }) => callData(() => http.PATCH(SCAN, { ...at(path), body })),
    quietly,
  );

export const useValidateScan = () =>
  useApiMutation(
    (path: ScanPath) =>
      callData(() => http.POST(`${SCAN}/validate`, at(path))),
    quietly,
  );

export const useStartScan = () =>
  useApiMutation(
    (path: ScanPath) => callData(() => http.POST(`${SCAN}/start`, at(path))),
    quietly,
  );

export const useCancelScan = () =>
  useApiMutation(
    (path: ScanPath) => callData(() => http.POST(`${SCAN}/cancel`, at(path))),
    onScans,
  );

export const useArchiveScan = () =>
  useApiMutation(
    (path: ScanPath) => callData(() => http.POST(`${SCAN}/archive`, at(path))),
    { ...onScans, success: "Scan archived." },
  );
