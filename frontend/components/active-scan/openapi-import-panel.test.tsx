// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { OpenApiImportPanel } from "./openapi-import-panel";

describe("OpenApiImportPanel", () => {
  it("waits for a scope", () => {
    const onImport = vi.fn();
    const { rerender } = render(
      <OpenApiImportPanel
        text=""
        result={null}
        scopeSelected={false}
        onTextChange={vi.fn()}
        onFileSelect={vi.fn()}
        onImport={onImport}
      />,
    );
    expect(screen.getByRole("button", { name: /sample import/i })).toBeDisabled();

    rerender(
      <OpenApiImportPanel
        text=""
        result={null}
        scopeSelected
        onTextChange={vi.fn()}
        onFileSelect={vi.fn()}
        onImport={onImport}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /sample import/i }));
    expect(onImport).toHaveBeenCalledOnce();
  });

  it("renders every import exclusion count", () => {
    render(
      <OpenApiImportPanel
        text="{}"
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
