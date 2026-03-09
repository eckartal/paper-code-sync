import { describe, expect, it } from "vitest";
import { AdapterRegistry, defaultAdapters } from "./index.js";

describe("AdapterRegistry", () => {
  it("detects frameworks from file extensions", () => {
    const registry = new AdapterRegistry(defaultAdapters);
    const result = registry.detectFrameworks(["App.swift", "Home.tsx", "Widget.dart"]);

    expect(result.frameworks).toContain("swiftui");
    expect(result.frameworks).toContain("react");
    expect(result.frameworks).toContain("flutter");
  });

  it("extracts SwiftUI states from source", () => {
    const registry = new AdapterRegistry(defaultAdapters);
    const states = registry.extractStates(
      "Features/OnboardingView.swift",
      `
      struct OnboardingView: View {
        @State private var step = 1
      }
      `
    );

    expect(states.some((state) => state.symbol === "OnboardingView")).toBe(true);
    expect(states.some((state) => state.stateKey === "step")).toBe(true);
  });
});
