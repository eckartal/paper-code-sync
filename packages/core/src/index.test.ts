import { describe, expect, it } from "vitest";
import type { DetectedState, MappingLink } from "@paper-sync/contracts";
import { generateProposals } from "./index.js";

describe("generateProposals", () => {
  it("creates unmapped-state proposal and drift issue", () => {
    const states: DetectedState[] = [
      {
        id: "s1",
        framework: "swiftui",
        filePath: "Features/PlanView.swift",
        symbol: "PlanView",
        stateKey: "isLoading"
      }
    ];

    const result = generateProposals({
      projectId: "project_1",
      direction: "code_to_paper",
      detectedStates: states,
      mappings: []
    });

    expect(result.proposedChanges.length).toBe(1);
    expect(result.driftIssues.length).toBe(1);
    expect(result.driftIssues[0].type).toBe("unmapped_state");
  });

  it("flags weak mapping confidence", () => {
    const states: DetectedState[] = [
      {
        id: "s2",
        framework: "react",
        filePath: "src/Home.tsx",
        symbol: "HomeScreen",
        stateKey: "activeTab"
      }
    ];

    const mappings: MappingLink[] = [
      {
        id: "m1",
        projectId: "project_1",
        paperNodeId: "node_1",
        framework: "react",
        codeAnchor: {
          filePath: "src/Home.tsx",
          symbol: "Home",
          stateKey: "activeTab"
        },
        confidence: 0.9,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }
    ];

    const result = generateProposals({
      projectId: "project_1",
      direction: "paper_to_code",
      detectedStates: states,
      mappings
    });

    expect(result.proposedChanges.length).toBe(1);
    expect(result.driftIssues.length).toBe(1);
    expect(result.driftIssues[0].type).toBe("broken_mapping");
  });
});
