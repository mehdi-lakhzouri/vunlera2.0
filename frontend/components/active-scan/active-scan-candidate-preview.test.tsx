// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ActiveScanCandidatePreview } from "./active-scan-candidate-preview";

describe("ActiveScanCandidatePreview", () => {
  it("renders request structure without stored values", () => {
    render(
      <ActiveScanCandidatePreview
        intent={{
          candidates: {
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
                url: "https://example.test/users?email=stored-secret-value",
                contentType: "application/json",
                pathParams: [],
                queryParams: [
                  { name: "email", value: "stored-secret-value", injectable: true, sensitive: false },
                ],
                headers: [],
                cookies: [],
                body: {
                  kind: "json",
                  template: { password: "stored-secret-value" },
                  injectionPointers: ["/password"],
                },
                redactions: [{ location: "body", pointer: "/password", reason: "sensitive" }],
              },
            ],
          },
        } as never}
      />,
    );

    expect(screen.getAllByText("POST").length).toBeGreaterThan(0);
    expect(screen.getByText(/\/password/)).toBeInTheDocument();
    expect(screen.queryByText(/stored-secret-value/)).not.toBeInTheDocument();
    expect(screen.getByText(/email=%E2%80%A6/)).toBeInTheDocument();
  });
});
