// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { OpenApiImportPanel } from "./openapi-import-panel";

describe("OpenApiImportPanel", () => {
  it("disables import until scope and JSON are supplied", () => {
    const onImport = vi.fn();
    const { rerender } = render(
      <OpenApiImportPanel
        text=""
        result={null}
        busy={false}
        scopeSelected={false}
        onTextChange={vi.fn()}
        onFileSelect={vi.fn()}
        onImport={onImport}
      />,
    );
    expect(screen.getByRole("button", { name: /import and redact/i })).toBeDisabled();

    rerender(
      <OpenApiImportPanel
        text='{"openapi":"3.0.0"}'
        result={null}
        busy={false}
        scopeSelected
        onTextChange={vi.fn()}
        onFileSelect={vi.fn()}
        onImport={onImport}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /import and redact/i }));
    expect(onImport).toHaveBeenCalledOnce();
  });

  it("renders every import exclusion count", () => {
    render(
      <OpenApiImportPanel
        text="{}"
        busy={false}
        scopeSelected
        onTextChange={vi.fn()}
        onFileSelect={vi.fn()}
        onImport={vi.fn()}
        result={{
          imported: 3,
          totalOperations: 10,
          redactionCount: 4,
          skipped: {
            duplicate: 1,
            outOfScope: 1,
            methodNotAllowed: 1,
            contentTypeNotAllowed: 1,
            dangerousPath: 3,
          },
        }}
      />,
    );
    expect(screen.getByText("Dangerous path")).toBeInTheDocument();
    expect(screen.getByText("Unsupported content type")).toBeInTheDocument();
    expect(screen.getByText("Redacted")).toBeInTheDocument();
  });
});
