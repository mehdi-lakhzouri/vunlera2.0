import { describe, expect, it } from "vitest";

import type { ScanProfileConfig } from "@/lib/scanning/types";
import {
  buildScanOverrides,
  buildScannerOverrides,
  computeEffectivePreview,
  formStateFromDefaults,
  validatePassiveForm,
  type PassiveScanFormState,
} from "@/lib/scans/passive-config";

const config: ScanProfileConfig = {
  scanProfileId: "spf_1",
  code: "PASSIVE_SAFE_SCAN",
  defaults: {
    passiveScan: {
      enabled: true,
      scanOnlyInScope: true,
      maxAlertsPerRule: 10,
      maxBodySizeInBytes: 2_621_440,
      defaultAlertThreshold: "MEDIUM",
      enabledScannerIds: [],
      disabledScannerIds: [],
      scannerThresholdOverrides: [],
      clearQueueBeforeScan: true,
    },
    spider: {
      recurse: true,
      subtreeOnly: true,
      maxChildren: 10,
      maxDepth: 5,
      maxDurationMinutes: 10,
      threadCount: 2,
      maxParseSizeBytes: 2_621_440,
      acceptCookies: true,
      sendRefererHeader: true,
      processForms: false,
      postForms: false,
    },
    ajaxSpider: {
      enabled: false,
      browser: "firefox-headless",
      maxDurationMinutes: 5,
      maxCrawlDepth: 5,
      maxCrawlStates: 0,
      eventWaitTimeMs: 1000,
      reloadWaitTimeMs: 1000,
      clickElementsOnce: true,
      randomInputs: false,
      clickDefaultElements: true,
      scopeCheck: "STRICT",
      subtreeOnly: true,
      logoutAvoidance: true,
    },
    clientSpider: {
      enabled: false,
      browser: "firefox-headless",
      maxDurationMinutes: 5,
      maxCrawlDepth: 5,
      maxChildren: 10,
      threadCount: 2,
      pageLoadTimeSecs: 5,
      initialLoadTimeSecs: 5,
      actionWaitTimeSecs: 1,
      scopeCheck: "STRICT",
      subtreeOnly: true,
      logoutAvoidance: true,
    },
    passiveScanMaxWaitMinutes: 10,
  },
  safety: {
    activeScanEnabled: false,
    ajaxSpiderEnabled: false,
    scanOnlyInScope: true,
    recurse: true,
    subtreeOnly: true,
    processForms: false,
    postForms: false,
  },
  boundaries: {
    maxAlertsPerRule: { min: 1, max: 100, default: 10 },
    maxBodySizeInBytes: { min: 524_288, max: 10_485_760, default: 2_621_440 },
    maxChildren: { min: 1, max: 100, default: 10 },
    maxDepth: { min: 1, max: 10, default: 5 },
    maxDurationMinutes: { min: 1, max: 15, default: 10 },
    threadCount: { min: 1, max: 8, default: 2 },
    maxParseSizeBytes: { min: 262_144, max: 10_485_760, default: 2_621_440 },
    passiveScanMaxWaitMinutes: { min: 1, max: 30, default: 10 },
  },
  ajaxBoundaries: {
    maxDurationMinutes: { min: 1, max: 15, default: 5 },
    maxCrawlDepth: { min: 1, max: 10, default: 5 },
    maxCrawlStates: { min: 0, max: 100, default: 0 },
    eventWaitTimeMs: { min: 100, max: 10_000, default: 1000 },
    reloadWaitTimeMs: { min: 100, max: 30_000, default: 1000 },
  },
  clientBoundaries: {
    maxDurationMinutes: { min: 1, max: 15, default: 5 },
    maxCrawlDepth: { min: 1, max: 10, default: 5 },
    maxChildren: { min: 1, max: 100, default: 10 },
    threadCount: { min: 1, max: 8, default: 2 },
    pageLoadTimeSecs: { min: 1, max: 60, default: 5 },
    initialLoadTimeSecs: { min: 1, max: 60, default: 5 },
    actionWaitTimeSecs: { min: 0, max: 30, default: 1 },
  },
  ajaxBrowsers: ["firefox-headless", "chrome-headless", "firefox"],
};

function baseState(): PassiveScanFormState {
  return formStateFromDefaults(config);
}

describe("formStateFromDefaults", () => {
  it("seeds the form from the backend effective defaults", () => {
    const state = baseState();
    expect(state.spider.maxDepth).toBe(5);
    expect(state.spider.acceptCookies).toBe(true);
    expect(state.passive.maxAlertsPerRule).toBe(10);
    expect(state.passive.defaultAlertThreshold).toBe("MEDIUM");
    expect(state.passiveScanMaxWaitMinutes).toBe(10);
    expect(state.scannerEdits).toEqual({});
  });
});

describe("buildScannerOverrides", () => {
  it("splits per-scanner edits into enable/disable/threshold arrays", () => {
    const result = buildScannerOverrides({
      "10010": { enabled: true },
      "10011": { enabled: false },
      "10020": { alertThreshold: "HIGH" },
      "10021": { enabled: true, alertThreshold: "LOW" },
    });
    expect(result.enabledScannerIds.sort()).toEqual(["10010", "10021"]);
    expect(result.disabledScannerIds).toEqual(["10011"]);
    expect(result.scannerThresholdOverrides).toEqual([
      { scannerId: "10020", alertThreshold: "HIGH" },
      { scannerId: "10021", alertThreshold: "LOW" },
    ]);
  });
});

describe("buildScanOverrides", () => {
  it("assembles the full override payload from the form state", () => {
    const state = baseState();
    state.passive.maxAlertsPerRule = 25;
    state.passive.defaultAlertThreshold = "HIGH";
    state.spider.maxDepth = 7;
    state.spider.acceptCookies = false;
    state.passiveScanMaxWaitMinutes = 20;
    state.scannerEdits = { "10010": { enabled: false } };

    const payload = buildScanOverrides(state);

    expect(payload.passiveScanConfig?.maxAlertsPerRule).toBe(25);
    expect(payload.passiveScanConfig?.defaultAlertThreshold).toBe("HIGH");
    expect(payload.passiveScanConfig?.disabledScannerIds).toEqual(["10010"]);
    expect(payload.spiderConfig?.maxDepth).toBe(7);
    expect(payload.spiderConfig?.acceptCookies).toBe(false);
    expect(payload.passiveScanMaxWaitMinutes).toBe(20);
  });

  it("omits empty scanner-override arrays to keep the payload lean", () => {
    const payload = buildScanOverrides(baseState());
    expect(payload.passiveScanConfig).not.toHaveProperty("enabledScannerIds");
    expect(payload.passiveScanConfig).not.toHaveProperty("disabledScannerIds");
    expect(payload.passiveScanConfig).not.toHaveProperty(
      "scannerThresholdOverrides",
    );
  });

  it("never emits safety-forced keys (the backend forces them)", () => {
    const payload = buildScanOverrides(baseState());
    // Spider safety invariants must not be in the payload at all.
    expect(payload.spiderConfig).not.toHaveProperty("recurse");
    expect(payload.spiderConfig).not.toHaveProperty("subtreeOnly");
    expect(payload.spiderConfig).not.toHaveProperty("processForms");
    expect(payload.spiderConfig).not.toHaveProperty("postForms");
    // Passive scope-only safety invariant must not be in the payload.
    expect(payload.passiveScanConfig).not.toHaveProperty("scanOnlyInScope");
  });
});

describe("validatePassiveForm", () => {
  it("accepts in-bounds values", () => {
    expect(validatePassiveForm(baseState(), config.boundaries)).toEqual({});
  });

  it("flags out-of-bounds and non-integer values against backend boundaries", () => {
    const state = baseState();
    state.spider.maxDepth = 99; // > 10
    state.passive.maxAlertsPerRule = 0; // < 1
    state.passiveScanMaxWaitMinutes = 5.5; // non-integer
    const errors = validatePassiveForm(state, config.boundaries);
    expect(errors.maxDepth).toBeDefined();
    expect(errors.maxAlertsPerRule).toBeDefined();
    expect(errors.passiveScanMaxWaitMinutes).toBeDefined();
  });

  it("skips Browser Discovery bounds when it is disabled", () => {
    const state = baseState();
    state.ajax.enabled = false;
    state.ajax.maxCrawlDepth = 999; // out of bounds, but ignored while disabled
    expect(
      validatePassiveForm(state, config.boundaries, config.ajaxBoundaries),
    ).toEqual({});
  });

  it("validates Browser Discovery bounds only when enabled (prefixed keys)", () => {
    const state = baseState();
    state.ajax.enabled = true;
    state.ajax.maxCrawlDepth = 999; // > 10
    state.ajax.eventWaitTimeMs = 10; // < 100
    const errors = validatePassiveForm(
      state,
      config.boundaries,
      config.ajaxBoundaries,
    );
    expect(errors["ajax.maxCrawlDepth"]).toBeDefined();
    expect(errors["ajax.eventWaitTimeMs"]).toBeDefined();
    // Ajax keys are namespaced so they never collide with spider fields.
    expect(errors.maxCrawlDepth).toBeUndefined();
  });
});

describe("Browser Discovery (Ajax) payload + preview", () => {
  it("defaults Browser Discovery to disabled", () => {
    expect(baseState().ajax.enabled).toBe(false);
    expect(buildScanOverrides(baseState()).ajaxSpiderConfig?.enabled).toBe(
      false,
    );
  });

  it("emits the enabled Browser Discovery block without locked fields", () => {
    const state = baseState();
    state.ajax.enabled = true;
    state.ajax.browser = "chrome-headless";
    state.ajax.maxCrawlDepth = 8;
    const ajax = buildScanOverrides(state).ajaxSpiderConfig;
    expect(ajax?.enabled).toBe(true);
    expect(ajax?.browser).toBe("chrome-headless");
    expect(ajax?.maxCrawlDepth).toBe(8);
    // Locked safety fields are never sent from the UI.
    expect(ajax).not.toHaveProperty("scopeCheck");
    expect(ajax).not.toHaveProperty("subtreeOnly");
    expect(ajax).not.toHaveProperty("logoutAvoidance");
  });

  it("pins Browser Discovery safety locks in the effective preview", () => {
    const state = baseState();
    state.ajax.enabled = true;
    const preview = computeEffectivePreview(state);
    expect(preview.ajaxSpider.enabled).toBe(true);
    expect(preview.ajaxSpider.scopeCheck).toBe("STRICT");
    expect(preview.ajaxSpider.subtreeOnly).toBe(true);
    expect(preview.ajaxSpider.logoutAvoidance).toBe(true);
  });
});

describe("computeEffectivePreview", () => {
  it("pins every safety invariant regardless of form input", () => {
    const preview = computeEffectivePreview(baseState());
    expect(preview.spider.recurse).toBe(true);
    expect(preview.spider.subtreeOnly).toBe(true);
    expect(preview.spider.processForms).toBe(false);
    expect(preview.spider.postForms).toBe(false);
    expect(preview.passiveScan.scanOnlyInScope).toBe(true);
  });

  it("counts applied scanner overrides", () => {
    const state = baseState();
    state.scannerEdits = {
      "10010": { enabled: false },
      "10020": { alertThreshold: "HIGH" },
    };
    expect(computeEffectivePreview(state).passiveScan.scannerOverrides).toBe(2);
  });
});

describe("Client Spider payload + validation", () => {
  it("defaults Client Spider to disabled", () => {
    expect(baseState().client.enabled).toBe(false);
    expect(buildScanOverrides(baseState()).clientSpiderConfig?.enabled).toBe(
      false,
    );
  });

  it("emits the enabled Client Spider block without locked fields", () => {
    const state = baseState();
    state.client.enabled = true;
    state.client.browser = "chrome-headless";
    state.client.maxCrawlDepth = 8;
    const client = buildScanOverrides(state).clientSpiderConfig;
    expect(client?.enabled).toBe(true);
    expect(client?.browser).toBe("chrome-headless");
    expect(client?.maxCrawlDepth).toBe(8);
    expect(client).not.toHaveProperty("scopeCheck");
    expect(client).not.toHaveProperty("subtreeOnly");
    expect(client).not.toHaveProperty("logoutAvoidance");
  });

  it("validates Client Spider bounds only when enabled (namespaced keys)", () => {
    const state = baseState();
    state.client.maxCrawlDepth = 999;
    expect(
      validatePassiveForm(
        state,
        config.boundaries,
        config.ajaxBoundaries,
        config.clientBoundaries,
      ),
    ).toEqual({});
    state.client.enabled = true;
    const errors = validatePassiveForm(
      state,
      config.boundaries,
      config.ajaxBoundaries,
      config.clientBoundaries,
    );
    expect(errors["client.maxCrawlDepth"]).toBeDefined();
    expect(errors.maxCrawlDepth).toBeUndefined();
  });

  it("pins Client Spider safety locks in the preview", () => {
    const state = baseState();
    state.client.enabled = true;
    const preview = computeEffectivePreview(state);
    expect(preview.clientSpider.enabled).toBe(true);
    expect(preview.clientSpider.scopeCheck).toBe("STRICT");
    expect(preview.clientSpider.subtreeOnly).toBe(true);
    expect(preview.clientSpider.logoutAvoidance).toBe(true);
  });
});
