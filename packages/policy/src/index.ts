import type { PolicyConfig, ProposedChange, VerificationResult } from "@paper-sync/contracts";

export type PolicyEvaluation = {
  allowed: boolean;
  reasons: string[];
};

export function evaluateForApply(
  changes: ProposedChange[],
  policy: PolicyConfig,
  verification?: VerificationResult
): PolicyEvaluation {
  const reasons: string[] = [];

  const lowConfidence = changes.filter((change) => change.confidence < policy.minConfidenceToApply);
  if (lowConfidence.length > 0) {
    reasons.push(
      `Low confidence changes detected: ${lowConfidence.map((c) => `${c.id}:${c.confidence.toFixed(2)}`).join(", ")}`
    );
  }

  const blockedChanges = changes.filter((change) => {
    const filePath = change.codeAnchor?.filePath;
    if (!filePath) {
      return false;
    }
    return pathBlocked(filePath, policy.blockedPathPatterns);
  });
  if (blockedChanges.length > 0) {
    reasons.push(
      `Blocked paths detected: ${blockedChanges
        .map((change) => `${change.id}:${change.codeAnchor?.filePath ?? "unknown"}`)
        .join(", ")}`
    );
  }

  if (policy.requireVerificationForApply && !verification) {
    reasons.push("Verification is required but missing");
  }

  if (verification) {
    if (!verification.buildPassed) reasons.push("Build failed");
    if (!verification.testsPassed) reasons.push("Tests failed");
    if (!verification.lintPassed) reasons.push("Lint failed");
  }

  return {
    allowed: reasons.length === 0,
    reasons
  };
}

export function pathBlocked(path: string, blockedPatterns: string[]): boolean {
  return blockedPatterns.some((pattern) => path.includes(pattern));
}
