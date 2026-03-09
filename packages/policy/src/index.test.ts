import { describe, expect, it } from "vitest";
import type { PolicyConfig, ProposedChange } from "@paper-sync/contracts";
import { evaluateForApply } from "./index.js";

const policy: PolicyConfig = {
  minConfidenceToApply: 0.8,
  blockedPathPatterns: [],
  requireVerificationForApply: true,
  disallowDirectMainWrites: true
};

const changes: ProposedChange[] = [
  {
    id: "c1",
    summary: "Change copy",
    direction: "paper_to_code",
    risk: "low",
    confidence: 0.95,
    fingerprint: "f1"
  }
];

describe("evaluateForApply", () => {
  it("blocks when verification missing", () => {
    const result = evaluateForApply(changes, policy, undefined);
    expect(result.allowed).toBe(false);
    expect(result.reasons.some((reason) => reason.includes("Verification is required"))).toBe(true);
  });

  it("allows when confidence and verification pass", () => {
    const result = evaluateForApply(changes, policy, {
      buildPassed: true,
      testsPassed: true,
      lintPassed: true,
      notes: []
    });
    expect(result.allowed).toBe(true);
  });

  it("blocks when change touches a blocked path pattern", () => {
    const result = evaluateForApply(
      [
        {
          ...changes[0],
          codeAnchor: {
            filePath: "ios/AppDelegate.swift",
            symbol: "AppDelegate"
          }
        }
      ],
      {
        ...policy,
        blockedPathPatterns: ["ios/AppDelegate.swift"]
      },
      {
        buildPassed: true,
        testsPassed: true,
        lintPassed: true,
        notes: []
      }
    );

    expect(result.allowed).toBe(false);
    expect(result.reasons.join(" | ")).toContain("Blocked paths detected");
  });
});
