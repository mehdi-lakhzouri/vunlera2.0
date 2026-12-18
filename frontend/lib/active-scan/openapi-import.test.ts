import { describe, expect, it } from "vitest";
import {
  buildLaunchIntentPayload,
  candidateDistributions,
  intentExecutionReadiness,
  OPENAPI_FRONTEND_MAX_BYTES,
  parseOpenApiJson,
  valueFreeUrl,
} from "./openapi-import";

describe("OpenAPI Active Scan helpers", () => {
  it("parses JSON objects and rejects invalid or oversized input", () => {
    expect(parseOpenApiJson('{"openapi":"3.0.0"}')).toEqual({
      openapi: "3.0.0",
    });
    expect(() => parseOpenApiJson("[]")).toThrow("JSON object");
    expect(() => parseOpenApiJson("{")).toThrow("valid JSON");
    expect(() =>
      parseOpenApiJson(`{"value":"${"a".repeat(OPENAPI_FRONTEND_MAX_BYTES)}"}`),
    ).toThrow("750 KiB");
  });

  it("aggregates request methods, content types, and input vectors", () => {
    const result = candidateDistributions({
      shapeVersion: 2,
      sourceType: "OPENAPI_IMPORT",
      sourceExecutionId: null,
      sourceRef: "OPENAPI_IMPORT",
      count: 1,
      cap: 10,
      includePatterns: [],
      excludePatterns: [],
      hash: "hash",
      resolvedAt: "2026-07-15T00:00:00.000Z",
      requests: [
        {
          method: "POST",
          url: "https://example.test/users?token=stored",
          contentType: "application/json",
          pathParams: [{ name: "id", value: "stored", injectable: true, sensitive: false }],
          queryParams: [{ name: "token", value: "stored", injectable: false, sensitive: true }],
          headers: [],
          cookies: [],
          body: { kind: "json", template: { email: "stored" }, injectionPointers: ["/email"] },
          redactions: [],
        },
      ],
    });

    expect(result).toEqual({
      candidateMode: "REQUEST",
      httpMethods: { POST: 1 },
      contentTypes: { "application/json": 1 },
      inputVectors: { PATH: 1, JSON: 1 },
    });
    expect(valueFreeUrl("https://example.test/users?token=stored")).toBe(
      "https://example.test/users?token=%E2%80%A6",
    );
  });

  it("derives release blockers and preserves request-mode capability resolution", () => {
    const payload = buildLaunchIntentPayload({
      targetId: "tgt_1",
      scopeId: "scp_1",
      policyVersionId: "aspv_1",
      guardrailVersionId: "asgv_1",
      candidateMode: "REQUEST",
      candidateSourceExecutionId: "scn_1",
      includePatterns: [],
      excludePatterns: [],
      overrides: { attackStrength: "LOW" },
    });
    expect(payload.overrides).toEqual({ attackStrength: "LOW" });

    const readiness = intentExecutionReadiness({
      queueDecision: {
        allowed: false,
        status: "RUNTIME_GATE_REQUIRED",
        blockers: [
          { code: "ACTIVE_SCAN_RUNTIME_GATE_REQUIRED", message: "runtime" },
          { code: "ACTIVE_SCAN_REQUEST_EXECUTION_DISABLED", message: "preview only" },
        ],
        releaseGate: { executable: false, code: "disabled", message: "preview only" },
      },
      riskDecision: { approvalRequired: false },
      lifecycle: { expired: false, consumed: false, approval: null },
    } as never);
    expect(readiness).toEqual({ ready: false, blockers: ["preview only"] });

    const serverReadiness = intentExecutionReadiness({
      readiness: {
        eligible: false,
        blockers: [{ code: "TARGET_HEALTH_STALE", message: "health is stale" }],
      },
    } as never);
    expect(serverReadiness).toEqual({
      ready: false,
      blockers: ["health is stale"],
    });
  });
});
