import type {
  AlertThreshold,
  NumericBound,
  PassiveScanner,
  ScanConfigOverrides,
  ScanProfileConfig,
  ScannerThresholdOverride,
} from "@/lib/api/types";

/**
 * Pure, UI-agnostic logic for the Passive Scan configuration experience. Keeping
 * the payload builder, effective-config preview, and bounds validation here (no
 * React) makes them unit-testable and guarantees the UI can only submit what the
 * backend actually applies. All bounds/defaults come from the backend contract
 * (`GET /scan-profiles/:id/config`) — nothing is hardcoded here.
 */

export const ALERT_THRESHOLDS: AlertThreshold[] = [
  "OFF",
  "DEFAULT",
  "LOW",
  "MEDIUM",
  "HIGH",
];

/** Editable spider (discovery) fields exposed in the UI. */
export interface SpiderFormState {
  maxDepth: number;
  maxChildren: number;
  maxDurationMinutes: number;
  threadCount: number;
  maxParseSizeBytes: number;
  acceptCookies: boolean;
  sendRefererHeader: boolean;
}

/** Editable passive-scanner engine fields exposed in the UI. */
export interface PassiveFormState {
  maxAlertsPerRule: number;
  maxBodySizeInBytes: number;
  defaultAlertThreshold: AlertThreshold;
}

/** Editable Browser Discovery (Ajax Spider) fields exposed in the UI. */
export interface AjaxFormState {
  enabled: boolean;
  browser: string;
  maxDurationMinutes: number;
  maxCrawlDepth: number;
  maxCrawlStates: number;
  eventWaitTimeMs: number;
  reloadWaitTimeMs: number;
  clickElementsOnce: boolean;
  randomInputs: boolean;
  clickDefaultElements: boolean;
}

/** Editable Client Spider fields exposed in the UI. */
export interface ClientFormState {
  enabled: boolean;
  browser: string;
  maxDurationMinutes: number;
  maxCrawlDepth: number;
  maxChildren: number;
  threadCount: number;
  pageLoadTimeSecs: number;
  initialLoadTimeSecs: number;
  actionWaitTimeSecs: number;
}

/** A user edit to a single ZAP scanner rule (delta from the live ZAP baseline). */
export interface ScannerEdit {
  enabled?: boolean;
  alertThreshold?: AlertThreshold;
}

export type ScannerEdits = Record<string, ScannerEdit>;

export interface PassiveScanFormState {
  spider: SpiderFormState;
  passive: PassiveFormState;
  ajax: AjaxFormState;
  client: ClientFormState;
  passiveScanMaxWaitMinutes: number;
  /** Keyed by scannerId; only rules the user actually touched. */
  scannerEdits: ScannerEdits;
}

/** Numeric fields the UI validates against the backend boundary table. */
export const SPIDER_NUMERIC_FIELDS = [
  "maxDepth",
  "maxChildren",
  "maxDurationMinutes",
  "threadCount",
  "maxParseSizeBytes",
] as const;

export const PASSIVE_NUMERIC_FIELDS = [
  "maxAlertsPerRule",
  "maxBodySizeInBytes",
] as const;

/** Numeric Browser Discovery fields validated against `ajaxBoundaries`. */
export const AJAX_NUMERIC_FIELDS = [
  "maxDurationMinutes",
  "maxCrawlDepth",
  "maxCrawlStates",
  "eventWaitTimeMs",
  "reloadWaitTimeMs",
] as const;

/** Numeric Client Spider fields validated against `clientBoundaries`. */
export const CLIENT_NUMERIC_FIELDS = [
  "maxDurationMinutes",
  "maxCrawlDepth",
  "maxChildren",
  "threadCount",
  "pageLoadTimeSecs",
  "initialLoadTimeSecs",
  "actionWaitTimeSecs",
] as const;

export interface FieldMeta {
  label: string;
  help: string;
  unit?: string;
}

export const SPIDER_FIELD_META: Record<
  keyof SpiderFormState,
  FieldMeta
> = {
  maxDepth: {
    label: "Max depth",
    help: "How many link levels the ZAP Spider follows from the target URL.",
  },
  maxChildren: {
    label: "Max children",
    help: "Maximum child URLs the Spider explores from a single node.",
  },
  maxDurationMinutes: {
    label: "Max duration",
    help: "Time budget for the Spider discovery phase.",
    unit: "min",
  },
  threadCount: {
    label: "Thread count",
    help: "Number of Spider worker threads used during discovery.",
  },
  maxParseSizeBytes: {
    label: "Max parse size",
    help: "Maximum response body size the Spider will parse.",
    unit: "bytes",
  },
  acceptCookies: {
    label: "Accept cookies",
    help: "Whether the Spider accepts and reuses cookies while crawling.",
  },
  sendRefererHeader: {
    label: "Send Referer header",
    help: "Whether the Spider sends a Referer header on discovered requests.",
  },
};

export const AJAX_FIELD_META: Record<keyof AjaxFormState, FieldMeta> = {
  enabled: {
    label: "Enable Browser Discovery",
    help: "Runs a real headless browser to crawl JavaScript-heavy / single-page apps the Regular Spider cannot see. Off by default; slower, and requires a browser inside the ZAP environment.",
  },
  browser: {
    label: "Browser",
    help: "Which headless browser ZAP uses. If it is unavailable in the ZAP environment the scan fails cleanly with a browser-unavailable error.",
  },
  maxDurationMinutes: {
    label: "Max duration",
    help: "Time budget for the browser crawl.",
    unit: "min",
  },
  maxCrawlDepth: {
    label: "Max crawl depth",
    help: "How deep the browser follows in-app navigation.",
  },
  maxCrawlStates: {
    label: "Max crawl states",
    help: "Cap on distinct UI states explored. 0 means unbounded.",
  },
  eventWaitTimeMs: {
    label: "Event wait",
    help: "Pause after each browser event so the app can react.",
    unit: "ms",
  },
  reloadWaitTimeMs: {
    label: "Reload wait",
    help: "Pause after a page reload before crawling continues.",
    unit: "ms",
  },
  clickElementsOnce: {
    label: "Click elements once",
    help: "Avoid clicking the same element repeatedly.",
  },
  randomInputs: {
    label: "Random inputs",
    help: "Type random values into form fields. Off by default (kept non-destructive).",
  },
  clickDefaultElements: {
    label: "Click default elements",
    help: "Use ZAP's default set of clickable elements.",
  },
};

export const CLIENT_FIELD_META: Record<keyof ClientFormState, FieldMeta> = {
  enabled: {
    label: "Enable Client Spider",
    help: "Browser-driven client-side crawl (ZAP Client Spider) — the recommended discovery for modern single-page apps. Off by default; needs a browser inside the ZAP environment.",
  },
  browser: {
    label: "Browser",
    help: "Which headless browser ZAP uses for the client-side crawl.",
  },
  maxDurationMinutes: {
    label: "Max duration",
    help: "Time budget for the client-side crawl.",
    unit: "min",
  },
  maxCrawlDepth: {
    label: "Max crawl depth",
    help: "How deep the crawler follows in-app navigation.",
  },
  maxChildren: {
    label: "Max children",
    help: "Maximum child links explored from a single node.",
  },
  threadCount: {
    label: "Thread count",
    help: "Number of parallel browser workers.",
  },
  pageLoadTimeSecs: {
    label: "Page load wait",
    help: "How long to wait for a page to load before crawling it.",
    unit: "s",
  },
  initialLoadTimeSecs: {
    label: "Initial load wait",
    help: "How long to wait for the app to initialise at the start.",
    unit: "s",
  },
  actionWaitTimeSecs: {
    label: "Action wait",
    help: "Pause after each browser action so the app can react.",
    unit: "s",
  },
};

export const PASSIVE_FIELD_META: Record<keyof PassiveFormState, FieldMeta> = {
  maxAlertsPerRule: {
    label: "Max alerts per rule",
    help: "Caps how many alerts a single passive rule can raise per scan.",
  },
  maxBodySizeInBytes: {
    label: "Max body size",
    help: "Largest response body the passive scanner will inspect.",
    unit: "bytes",
  },
  defaultAlertThreshold: {
    label: "Default alert threshold",
    help: "Applied to every passive scanner rule unless overridden per rule.",
  },
};

/** Safety-forced fields shown as locked (backend forces these regardless). */
export const SAFETY_INVARIANT_LABELS: { key: string; label: string }[] = [
  { key: "scanOnlyInScope", label: "Passive scan only in scope" },
  { key: "recurse", label: "Spider recurse within scope" },
  { key: "subtreeOnly", label: "Spider stays in target subtree" },
  { key: "processForms", label: "Form submission disabled" },
  { key: "postForms", label: "Form POST disabled" },
  { key: "activeScanEnabled", label: "Active scan disabled" },
  { key: "ajaxSpiderEnabled", label: "AJAX spider disabled" },
];

/** Seeds a form state from the backend effective defaults (`/config`). */
export function formStateFromDefaults(
  config: ScanProfileConfig,
): PassiveScanFormState {
  const {
    passiveScan,
    spider,
    ajaxSpider,
    clientSpider,
    passiveScanMaxWaitMinutes,
  } = config.defaults;
  return {
    spider: {
      maxDepth: spider.maxDepth,
      maxChildren: spider.maxChildren,
      maxDurationMinutes: spider.maxDurationMinutes,
      threadCount: spider.threadCount,
      maxParseSizeBytes: spider.maxParseSizeBytes,
      acceptCookies: spider.acceptCookies,
      sendRefererHeader: spider.sendRefererHeader,
    },
    passive: {
      maxAlertsPerRule: passiveScan.maxAlertsPerRule,
      maxBodySizeInBytes: passiveScan.maxBodySizeInBytes,
      defaultAlertThreshold: passiveScan.defaultAlertThreshold,
    },
    ajax: {
      enabled: ajaxSpider.enabled,
      browser: ajaxSpider.browser,
      maxDurationMinutes: ajaxSpider.maxDurationMinutes,
      maxCrawlDepth: ajaxSpider.maxCrawlDepth,
      maxCrawlStates: ajaxSpider.maxCrawlStates,
      eventWaitTimeMs: ajaxSpider.eventWaitTimeMs,
      reloadWaitTimeMs: ajaxSpider.reloadWaitTimeMs,
      clickElementsOnce: ajaxSpider.clickElementsOnce,
      randomInputs: ajaxSpider.randomInputs,
      clickDefaultElements: ajaxSpider.clickDefaultElements,
    },
    client: {
      enabled: clientSpider.enabled,
      browser: clientSpider.browser,
      maxDurationMinutes: clientSpider.maxDurationMinutes,
      maxCrawlDepth: clientSpider.maxCrawlDepth,
      maxChildren: clientSpider.maxChildren,
      threadCount: clientSpider.threadCount,
      pageLoadTimeSecs: clientSpider.pageLoadTimeSecs,
      initialLoadTimeSecs: clientSpider.initialLoadTimeSecs,
      actionWaitTimeSecs: clientSpider.actionWaitTimeSecs,
    },
    passiveScanMaxWaitMinutes,
    scannerEdits: {},
  };
}

function boundError(
  value: number,
  bound: NumericBound | undefined,
  label: string,
): string | null {
  if (!bound) return null;
  if (!Number.isInteger(value)) return `${label} must be a whole number.`;
  if (value < bound.min || value > bound.max) {
    return `${label} must be between ${bound.min.toLocaleString()} and ${bound.max.toLocaleString()}.`;
  }
  return null;
}

/**
 * Validates the numeric form fields against the backend boundary tables. Ajax
 * fields are validated only when Browser Discovery is enabled, against the
 * separate `ajaxBoundaries` map (the ajax field names would otherwise collide
 * with the spider boundary keys). Ajax error keys are prefixed with `ajax.`.
 */
export function validatePassiveForm(
  state: PassiveScanFormState,
  boundaries: Record<string, NumericBound>,
  ajaxBoundaries?: Record<string, NumericBound>,
  clientBoundaries?: Record<string, NumericBound>,
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const field of SPIDER_NUMERIC_FIELDS) {
    const err = boundError(
      state.spider[field],
      boundaries[field],
      SPIDER_FIELD_META[field].label,
    );
    if (err) errors[field] = err;
  }
  for (const field of PASSIVE_NUMERIC_FIELDS) {
    const err = boundError(
      state.passive[field],
      boundaries[field],
      PASSIVE_FIELD_META[field].label,
    );
    if (err) errors[field] = err;
  }
  const waitErr = boundError(
    state.passiveScanMaxWaitMinutes,
    boundaries.passiveScanMaxWaitMinutes,
    "Passive wait",
  );
  if (waitErr) errors.passiveScanMaxWaitMinutes = waitErr;

  if (state.ajax.enabled && ajaxBoundaries) {
    for (const field of AJAX_NUMERIC_FIELDS) {
      const err = boundError(
        state.ajax[field],
        ajaxBoundaries[field],
        `Browser Discovery ${AJAX_FIELD_META[field].label}`,
      );
      if (err) errors[`ajax.${field}`] = err;
    }
  }

  if (state.client.enabled && clientBoundaries) {
    for (const field of CLIENT_NUMERIC_FIELDS) {
      const err = boundError(
        state.client[field],
        clientBoundaries[field],
        `Client Spider ${CLIENT_FIELD_META[field].label}`,
      );
      if (err) errors[`client.${field}`] = err;
    }
  }
  return errors;
}

/** Splits per-scanner edits into the three backend override arrays. */
export function buildScannerOverrides(edits: ScannerEdits): {
  enabledScannerIds: string[];
  disabledScannerIds: string[];
  scannerThresholdOverrides: ScannerThresholdOverride[];
} {
  const enabledScannerIds: string[] = [];
  const disabledScannerIds: string[] = [];
  const scannerThresholdOverrides: ScannerThresholdOverride[] = [];
  for (const [scannerId, edit] of Object.entries(edits)) {
    if (edit.enabled === true) enabledScannerIds.push(scannerId);
    if (edit.enabled === false) disabledScannerIds.push(scannerId);
    if (edit.alertThreshold) {
      scannerThresholdOverrides.push({
        scannerId,
        alertThreshold: edit.alertThreshold,
      });
    }
  }
  return { enabledScannerIds, disabledScannerIds, scannerThresholdOverrides };
}

/**
 * Builds the full `ScanConfigOverrides` payload from the custom form. Only the
 * UI-exposed, backend-applied fields are included; safety-forced fields are never
 * sent (the backend forces them regardless). Scanner arrays are omitted when
 * empty to keep the payload lean.
 */
export function buildScanOverrides(
  state: PassiveScanFormState,
): ScanConfigOverrides {
  const scanners = buildScannerOverrides(state.scannerEdits);
  return {
    spiderConfig: {
      maxDepth: state.spider.maxDepth,
      maxChildren: state.spider.maxChildren,
      maxDurationMinutes: state.spider.maxDurationMinutes,
      threadCount: state.spider.threadCount,
      maxParseSizeBytes: state.spider.maxParseSizeBytes,
      acceptCookies: state.spider.acceptCookies,
      sendRefererHeader: state.spider.sendRefererHeader,
    },
    passiveScanConfig: {
      maxAlertsPerRule: state.passive.maxAlertsPerRule,
      maxBodySizeInBytes: state.passive.maxBodySizeInBytes,
      defaultAlertThreshold: state.passive.defaultAlertThreshold,
      ...(scanners.enabledScannerIds.length > 0 && {
        enabledScannerIds: scanners.enabledScannerIds,
      }),
      ...(scanners.disabledScannerIds.length > 0 && {
        disabledScannerIds: scanners.disabledScannerIds,
      }),
      ...(scanners.scannerThresholdOverrides.length > 0 && {
        scannerThresholdOverrides: scanners.scannerThresholdOverrides,
      }),
    },
    ajaxSpiderConfig: {
      enabled: state.ajax.enabled,
      browser: state.ajax.browser,
      maxDurationMinutes: state.ajax.maxDurationMinutes,
      maxCrawlDepth: state.ajax.maxCrawlDepth,
      maxCrawlStates: state.ajax.maxCrawlStates,
      eventWaitTimeMs: state.ajax.eventWaitTimeMs,
      reloadWaitTimeMs: state.ajax.reloadWaitTimeMs,
      clickElementsOnce: state.ajax.clickElementsOnce,
      randomInputs: state.ajax.randomInputs,
      clickDefaultElements: state.ajax.clickDefaultElements,
    },
    clientSpiderConfig: {
      enabled: state.client.enabled,
      browser: state.client.browser,
      maxDurationMinutes: state.client.maxDurationMinutes,
      maxCrawlDepth: state.client.maxCrawlDepth,
      maxChildren: state.client.maxChildren,
      threadCount: state.client.threadCount,
      pageLoadTimeSecs: state.client.pageLoadTimeSecs,
      initialLoadTimeSecs: state.client.initialLoadTimeSecs,
      actionWaitTimeSecs: state.client.actionWaitTimeSecs,
    },
    passiveScanMaxWaitMinutes: state.passiveScanMaxWaitMinutes,
  };
}

export interface EffectiveConfigPreview {
  passiveScan: {
    maxAlertsPerRule: number;
    maxBodySizeInBytes: number;
    defaultAlertThreshold: AlertThreshold;
    scanOnlyInScope: true;
    scannerOverrides: number;
  };
  spider: {
    maxDepth: number;
    maxChildren: number;
    maxDurationMinutes: number;
    threadCount: number;
    maxParseSizeBytes: number;
    acceptCookies: boolean;
    sendRefererHeader: boolean;
    recurse: true;
    subtreeOnly: true;
    processForms: false;
    postForms: false;
  };
  ajaxSpider: {
    enabled: boolean;
    browser: string;
    maxCrawlDepth: number;
    maxDurationMinutes: number;
    scopeCheck: "STRICT";
    subtreeOnly: true;
    logoutAvoidance: true;
  };
  clientSpider: {
    enabled: boolean;
    browser: string;
    maxCrawlDepth: number;
    maxDurationMinutes: number;
    scopeCheck: "STRICT";
    subtreeOnly: true;
    logoutAvoidance: true;
  };
  passiveScanMaxWaitMinutes: number;
}

/**
 * Mirrors the backend `buildEffectiveConfig` merge (defaults → overrides →
 * safety) so the pre-launch preview matches what will actually run. Safety-forced
 * fields are pinned exactly as the backend pins them.
 */
export function computeEffectivePreview(
  state: PassiveScanFormState,
): EffectiveConfigPreview {
  const scanners = buildScannerOverrides(state.scannerEdits);
  return {
    passiveScan: {
      maxAlertsPerRule: state.passive.maxAlertsPerRule,
      maxBodySizeInBytes: state.passive.maxBodySizeInBytes,
      defaultAlertThreshold: state.passive.defaultAlertThreshold,
      scanOnlyInScope: true,
      scannerOverrides:
        scanners.enabledScannerIds.length +
        scanners.disabledScannerIds.length +
        scanners.scannerThresholdOverrides.length,
    },
    spider: {
      maxDepth: state.spider.maxDepth,
      maxChildren: state.spider.maxChildren,
      maxDurationMinutes: state.spider.maxDurationMinutes,
      threadCount: state.spider.threadCount,
      maxParseSizeBytes: state.spider.maxParseSizeBytes,
      acceptCookies: state.spider.acceptCookies,
      sendRefererHeader: state.spider.sendRefererHeader,
      recurse: true,
      subtreeOnly: true,
      processForms: false,
      postForms: false,
    },
    ajaxSpider: {
      enabled: state.ajax.enabled,
      browser: state.ajax.browser,
      maxCrawlDepth: state.ajax.maxCrawlDepth,
      maxDurationMinutes: state.ajax.maxDurationMinutes,
      scopeCheck: "STRICT",
      subtreeOnly: true,
      logoutAvoidance: true,
    },
    clientSpider: {
      enabled: state.client.enabled,
      browser: state.client.browser,
      maxCrawlDepth: state.client.maxCrawlDepth,
      maxDurationMinutes: state.client.maxDurationMinutes,
      scopeCheck: "STRICT",
      subtreeOnly: true,
      logoutAvoidance: true,
    },
    passiveScanMaxWaitMinutes: state.passiveScanMaxWaitMinutes,
  };
}

/** The effective threshold a scanner will run at given the form state. */
export function effectiveScannerThreshold(
  scanner: PassiveScanner,
  state: PassiveScanFormState,
): AlertThreshold | string {
  const edit = state.scannerEdits[scanner.id];
  if (edit?.alertThreshold) return edit.alertThreshold;
  return state.passive.defaultAlertThreshold;
}

/** The effective enabled state a scanner will run at given the form state. */
export function effectiveScannerEnabled(
  scanner: PassiveScanner,
  state: PassiveScanFormState,
): boolean {
  const edit = state.scannerEdits[scanner.id];
  return edit?.enabled ?? scanner.enabled;
}

/** Human-readable byte size (KB / MB) for parse/body limits. */
export function formatBytes(value: number): string {
  if (value >= 1024 * 1024) {
    return `${(value / (1024 * 1024)).toLocaleString(undefined, {
      maximumFractionDigits: 1,
    })} MB`;
  }
  return `${(value / 1024).toLocaleString(undefined, {
    maximumFractionDigits: 0,
  })} KB`;
}
