"use client";

import * as React from "react";

import { AlertTriangle } from "lucide-react";

import type { ScanProfileConfig } from "@/lib/scanning/types";
import {
  AJAX_FIELD_META,
  CLIENT_FIELD_META,
  formatBytes,
  SPIDER_FIELD_META,
  type PassiveScanFormState,
} from "@/lib/scans/passive-config";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  BrowserSelect,
  ConfigSection,
  HelpLabel,
  NumberField,
  ToggleField,
} from "./scan-config-form-fields";
import { WizardStepIntro } from "./scan-config-wizard";

export interface CustomScanStepProps {
  config: ScanProfileConfig;
  formState: PassiveScanFormState;
  setFormState: React.Dispatch<
    React.SetStateAction<PassiveScanFormState | null>
  >;
  errors: Record<string, string>;
  open: boolean;
}

export function DiscoveryConfigStep({
  config,
  formState,
  setFormState,
  errors,
}: CustomScanStepProps) {
  const boundaries = config.boundaries;
  const update = (
    patch: (state: PassiveScanFormState) => PassiveScanFormState,
  ) => setFormState((state) => (state ? patch(state) : state));

  return (
    <>
      <WizardStepIntro
        eyebrow="Step 2 · Discovery"
        title="Start with the regular Spider"
        description="This is the recommended path for every target. Browser-powered discovery remains optional and passive-only."
      />
      <ConfigSection
        title="Discovery (Spider)"
        desc="Tunes only the crawl that feeds passive analysis — not the passive rules."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <NumberField
            id="maxDepth"
            meta={SPIDER_FIELD_META.maxDepth}
            value={formState.spider.maxDepth}
            bound={boundaries.maxDepth}
            error={errors.maxDepth}
            onChange={(value) =>
              update((state) => ({
                ...state,
                spider: { ...state.spider, maxDepth: value },
              }))
            }
          />
          <NumberField
            id="maxChildren"
            meta={SPIDER_FIELD_META.maxChildren}
            value={formState.spider.maxChildren}
            bound={boundaries.maxChildren}
            error={errors.maxChildren}
            onChange={(value) =>
              update((state) => ({
                ...state,
                spider: { ...state.spider, maxChildren: value },
              }))
            }
          />
          <NumberField
            id="maxDurationMinutes"
            meta={SPIDER_FIELD_META.maxDurationMinutes}
            value={formState.spider.maxDurationMinutes}
            bound={boundaries.maxDurationMinutes}
            error={errors.maxDurationMinutes}
            onChange={(value) =>
              update((state) => ({
                ...state,
                spider: { ...state.spider, maxDurationMinutes: value },
              }))
            }
          />
          <NumberField
            id="threadCount"
            meta={SPIDER_FIELD_META.threadCount}
            value={formState.spider.threadCount}
            bound={boundaries.threadCount}
            error={errors.threadCount}
            onChange={(value) =>
              update((state) => ({
                ...state,
                spider: { ...state.spider, threadCount: value },
              }))
            }
          />
          <NumberField
            id="maxParseSizeBytes"
            meta={SPIDER_FIELD_META.maxParseSizeBytes}
            value={formState.spider.maxParseSizeBytes}
            bound={boundaries.maxParseSizeBytes}
            error={errors.maxParseSizeBytes}
            hint={formatBytes(formState.spider.maxParseSizeBytes)}
            onChange={(value) =>
              update((state) => ({
                ...state,
                spider: { ...state.spider, maxParseSizeBytes: value },
              }))
            }
          />
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <ToggleField
            meta={SPIDER_FIELD_META.acceptCookies}
            checked={formState.spider.acceptCookies}
            onChange={(value) =>
              update((state) => ({
                ...state,
                spider: { ...state.spider, acceptCookies: value },
              }))
            }
          />
          <ToggleField
            meta={SPIDER_FIELD_META.sendRefererHeader}
            checked={formState.spider.sendRefererHeader}
            onChange={(value) =>
              update((state) => ({
                ...state,
                spider: { ...state.spider, sendRefererHeader: value },
              }))
            }
          />
        </div>
      </ConfigSection>

      <ConfigSection
        title="Discovery (Browser)"
        desc="Optional browser-driven crawl for JavaScript-heavy / single-page apps. Disabled by default, and never runs active-scan attacks."
      >
        <ToggleField
          meta={AJAX_FIELD_META.enabled}
          checked={formState.ajax.enabled}
          onChange={(value) =>
            update((state) => ({
              ...state,
              ajax: { ...state.ajax, enabled: value },
            }))
          }
        />
        {formState.ajax.enabled && (
          <>
            <Alert className="mt-3">
              <AlertTriangle className="size-4" />
              <AlertTitle>Browser Discovery is slower</AlertTitle>
              <AlertDescription>
                It depends on a browser being available inside the ZAP
                environment. If the browser is unavailable, the scan fails
                cleanly with a browser-unavailable error.
              </AlertDescription>
            </Alert>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <HelpLabel
                  htmlFor="ajax-browser"
                  label={AJAX_FIELD_META.browser.label}
                  help={AJAX_FIELD_META.browser.help}
                />
                <BrowserSelect
                  id="ajax-browser"
                  value={formState.ajax.browser}
                  options={config.ajaxBrowsers}
                  onChange={(value) =>
                    update((state) => ({
                      ...state,
                      ajax: { ...state.ajax, browser: value },
                    }))
                  }
                />
                <p className="text-[11px] text-muted-foreground">
                  {AJAX_FIELD_META.browser.help}
                </p>
              </div>
              <NumberField
                id="ajax-maxDurationMinutes"
                meta={AJAX_FIELD_META.maxDurationMinutes}
                value={formState.ajax.maxDurationMinutes}
                bound={config.ajaxBoundaries.maxDurationMinutes}
                error={errors["ajax.maxDurationMinutes"]}
                onChange={(value) =>
                  update((state) => ({
                    ...state,
                    ajax: { ...state.ajax, maxDurationMinutes: value },
                  }))
                }
              />
              <NumberField
                id="ajax-maxCrawlDepth"
                meta={AJAX_FIELD_META.maxCrawlDepth}
                value={formState.ajax.maxCrawlDepth}
                bound={config.ajaxBoundaries.maxCrawlDepth}
                error={errors["ajax.maxCrawlDepth"]}
                onChange={(value) =>
                  update((state) => ({
                    ...state,
                    ajax: { ...state.ajax, maxCrawlDepth: value },
                  }))
                }
              />
              <NumberField
                id="ajax-maxCrawlStates"
                meta={AJAX_FIELD_META.maxCrawlStates}
                value={formState.ajax.maxCrawlStates}
                bound={config.ajaxBoundaries.maxCrawlStates}
                error={errors["ajax.maxCrawlStates"]}
                onChange={(value) =>
                  update((state) => ({
                    ...state,
                    ajax: { ...state.ajax, maxCrawlStates: value },
                  }))
                }
              />
              <NumberField
                id="ajax-eventWaitTimeMs"
                meta={AJAX_FIELD_META.eventWaitTimeMs}
                value={formState.ajax.eventWaitTimeMs}
                bound={config.ajaxBoundaries.eventWaitTimeMs}
                error={errors["ajax.eventWaitTimeMs"]}
                onChange={(value) =>
                  update((state) => ({
                    ...state,
                    ajax: { ...state.ajax, eventWaitTimeMs: value },
                  }))
                }
              />
              <NumberField
                id="ajax-reloadWaitTimeMs"
                meta={AJAX_FIELD_META.reloadWaitTimeMs}
                value={formState.ajax.reloadWaitTimeMs}
                bound={config.ajaxBoundaries.reloadWaitTimeMs}
                error={errors["ajax.reloadWaitTimeMs"]}
                onChange={(value) =>
                  update((state) => ({
                    ...state,
                    ajax: { ...state.ajax, reloadWaitTimeMs: value },
                  }))
                }
              />
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <ToggleField
                meta={AJAX_FIELD_META.clickElementsOnce}
                checked={formState.ajax.clickElementsOnce}
                onChange={(value) =>
                  update((state) => ({
                    ...state,
                    ajax: { ...state.ajax, clickElementsOnce: value },
                  }))
                }
              />
              <ToggleField
                meta={AJAX_FIELD_META.clickDefaultElements}
                checked={formState.ajax.clickDefaultElements}
                onChange={(value) =>
                  update((state) => ({
                    ...state,
                    ajax: { ...state.ajax, clickDefaultElements: value },
                  }))
                }
              />
              <ToggleField
                meta={AJAX_FIELD_META.randomInputs}
                checked={formState.ajax.randomInputs}
                onChange={(value) =>
                  update((state) => ({
                    ...state,
                    ajax: { ...state.ajax, randomInputs: value },
                  }))
                }
              />
            </div>
          </>
        )}
      </ConfigSection>

      <ConfigSection
        title="Discovery (Client Spider)"
        desc="Optional client-side browser crawl (ZAP Client Spider) — the recommended discovery for modern single-page apps. Disabled by default."
      >
        <ToggleField
          meta={CLIENT_FIELD_META.enabled}
          checked={formState.client.enabled}
          onChange={(value) =>
            update((state) => ({
              ...state,
              client: { ...state.client, enabled: value },
            }))
          }
        />
        {formState.client.enabled && (
          <>
            <Alert className="mt-3">
              <AlertTriangle className="size-4" />
              <AlertTitle>Client Spider needs a browser</AlertTitle>
              <AlertDescription>
                It depends on a browser being available inside the ZAP
                environment. If the browser is unavailable, the scan fails
                cleanly with a browser-unavailable error.
              </AlertDescription>
            </Alert>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <HelpLabel
                  htmlFor="client-browser"
                  label={CLIENT_FIELD_META.browser.label}
                  help={CLIENT_FIELD_META.browser.help}
                />
                <BrowserSelect
                  id="client-browser"
                  value={formState.client.browser}
                  options={config.ajaxBrowsers}
                  onChange={(value) =>
                    update((state) => ({
                      ...state,
                      client: { ...state.client, browser: value },
                    }))
                  }
                />
                <p className="text-[11px] text-muted-foreground">
                  {CLIENT_FIELD_META.browser.help}
                </p>
              </div>
              <NumberField
                id="client-maxDurationMinutes"
                meta={CLIENT_FIELD_META.maxDurationMinutes}
                value={formState.client.maxDurationMinutes}
                bound={config.clientBoundaries.maxDurationMinutes}
                error={errors["client.maxDurationMinutes"]}
                onChange={(value) =>
                  update((state) => ({
                    ...state,
                    client: { ...state.client, maxDurationMinutes: value },
                  }))
                }
              />
              <NumberField
                id="client-maxCrawlDepth"
                meta={CLIENT_FIELD_META.maxCrawlDepth}
                value={formState.client.maxCrawlDepth}
                bound={config.clientBoundaries.maxCrawlDepth}
                error={errors["client.maxCrawlDepth"]}
                onChange={(value) =>
                  update((state) => ({
                    ...state,
                    client: { ...state.client, maxCrawlDepth: value },
                  }))
                }
              />
              <NumberField
                id="client-maxChildren"
                meta={CLIENT_FIELD_META.maxChildren}
                value={formState.client.maxChildren}
                bound={config.clientBoundaries.maxChildren}
                error={errors["client.maxChildren"]}
                onChange={(value) =>
                  update((state) => ({
                    ...state,
                    client: { ...state.client, maxChildren: value },
                  }))
                }
              />
              <NumberField
                id="client-threadCount"
                meta={CLIENT_FIELD_META.threadCount}
                value={formState.client.threadCount}
                bound={config.clientBoundaries.threadCount}
                error={errors["client.threadCount"]}
                onChange={(value) =>
                  update((state) => ({
                    ...state,
                    client: { ...state.client, threadCount: value },
                  }))
                }
              />
              <NumberField
                id="client-pageLoadTimeSecs"
                meta={CLIENT_FIELD_META.pageLoadTimeSecs}
                value={formState.client.pageLoadTimeSecs}
                bound={config.clientBoundaries.pageLoadTimeSecs}
                error={errors["client.pageLoadTimeSecs"]}
                onChange={(value) =>
                  update((state) => ({
                    ...state,
                    client: { ...state.client, pageLoadTimeSecs: value },
                  }))
                }
              />
              <NumberField
                id="client-initialLoadTimeSecs"
                meta={CLIENT_FIELD_META.initialLoadTimeSecs}
                value={formState.client.initialLoadTimeSecs}
                bound={config.clientBoundaries.initialLoadTimeSecs}
                error={errors["client.initialLoadTimeSecs"]}
                onChange={(value) =>
                  update((state) => ({
                    ...state,
                    client: { ...state.client, initialLoadTimeSecs: value },
                  }))
                }
              />
              <NumberField
                id="client-actionWaitTimeSecs"
                meta={CLIENT_FIELD_META.actionWaitTimeSecs}
                value={formState.client.actionWaitTimeSecs}
                bound={config.clientBoundaries.actionWaitTimeSecs}
                error={errors["client.actionWaitTimeSecs"]}
                onChange={(value) =>
                  update((state) => ({
                    ...state,
                    client: { ...state.client, actionWaitTimeSecs: value },
                  }))
                }
              />
            </div>
          </>
        )}
      </ConfigSection>
    </>
  );
}
