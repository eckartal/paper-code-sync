import { createHash } from "node:crypto";
import {
  type ChangeRisk,
  type DetectedState,
  type DriftIssue,
  type MappingLink,
  type ProposedChange,
  type SyncDirection,
  nowIso,
  newId
} from "@paper-sync/contracts";

export type PatchIntent = {
  summary: string;
  direction: SyncDirection;
  risk: ChangeRisk;
  confidence: number;
  paperNodeId?: string;
  codeAnchor?: {
    filePath: string;
    symbol: string;
    stateKey?: string;
  };
};

export function fingerprintForIntent(intent: PatchIntent): string {
  const canonical = JSON.stringify(intent, Object.keys(intent).sort());
  return createHash("sha256").update(canonical).digest("hex").slice(0, 24);
}

export function normalizeConfidence(raw: number): number {
  if (Number.isNaN(raw) || !Number.isFinite(raw)) {
    return 0;
  }
  return Math.max(0, Math.min(1, raw));
}

export function toProposedChange(id: string, intent: PatchIntent): ProposedChange {
  return {
    id,
    summary: intent.summary,
    direction: intent.direction,
    risk: intent.risk,
    confidence: normalizeConfidence(intent.confidence),
    paperNodeId: intent.paperNodeId,
    codeAnchor: intent.codeAnchor,
    fingerprint: fingerprintForIntent(intent)
  };
}

export function mappingConfidence(state: DetectedState, mapping: MappingLink): number {
  let score = 0.4;
  if (state.framework === mapping.framework) score += 0.2;
  if (state.symbol === mapping.codeAnchor.symbol) score += 0.25;
  if (state.stateKey && mapping.codeAnchor.stateKey && state.stateKey === mapping.codeAnchor.stateKey) score += 0.15;
  return normalizeConfidence(score);
}

export type ProposalInput = {
  projectId: string;
  direction: SyncDirection;
  detectedStates: DetectedState[];
  mappings: MappingLink[];
};

export type ProposalOutput = {
  proposedChanges: ProposedChange[];
  driftIssues: DriftIssue[];
};

export function generateProposals(input: ProposalInput): ProposalOutput {
  const proposals: ProposedChange[] = [];
  const driftIssues: DriftIssue[] = [];

  const mappingByAnchor = new Map(
    input.mappings.map((mapping) => [
      `${mapping.codeAnchor.filePath}|${mapping.codeAnchor.symbol}|${mapping.codeAnchor.stateKey ?? ""}`,
      mapping
    ])
  );

  for (const state of input.detectedStates) {
    const key = `${state.filePath}|${state.symbol}|${state.stateKey ?? ""}`;
    let mapping = mappingByAnchor.get(key);
    if (!mapping) {
      mapping = input.mappings.find((candidate) => {
        const sameFile = candidate.codeAnchor.filePath === state.filePath;
        const sameStateKey = (candidate.codeAnchor.stateKey ?? "") === (state.stateKey ?? "");
        return sameFile && sameStateKey;
      });
    }

    if (!mapping) {
      driftIssues.push({
        id: newId("drift"),
        projectId: input.projectId,
        severity: "medium",
        type: "unmapped_state",
        description: `No mapping for ${state.symbol}${state.stateKey ? `.${state.stateKey}` : ""}`,
        codeAnchor: {
          filePath: state.filePath,
          symbol: state.symbol,
          stateKey: state.stateKey
        },
        createdAt: nowIso()
      });

      proposals.push(
        toProposedChange(newId("change"), {
          summary: `Create mapping for ${state.symbol}${state.stateKey ? `.${state.stateKey}` : ""}`,
          direction: input.direction,
          risk: "low",
          confidence: 0.7,
          codeAnchor: {
            filePath: state.filePath,
            symbol: state.symbol,
            stateKey: state.stateKey
          }
        })
      );
      continue;
    }

    const confidence = mappingConfidence(state, mapping);
    if (confidence < 0.8) {
      driftIssues.push({
        id: newId("drift"),
        projectId: input.projectId,
        severity: "medium",
        type: "broken_mapping",
        description: `Weak mapping confidence (${confidence.toFixed(2)}) for ${state.symbol}`,
        paperNodeId: mapping.paperNodeId,
        codeAnchor: mapping.codeAnchor,
        createdAt: nowIso()
      });

      proposals.push(
        toProposedChange(newId("change"), {
          summary: `Review mapping confidence for ${state.symbol}`,
          direction: input.direction,
          risk: "medium",
          confidence,
          paperNodeId: mapping.paperNodeId,
          codeAnchor: mapping.codeAnchor
        })
      );
    }
  }

  return { proposedChanges: dedupeByFingerprint(proposals), driftIssues };
}

function dedupeByFingerprint(changes: ProposedChange[]): ProposedChange[] {
  const seen = new Set<string>();
  const output: ProposedChange[] = [];
  for (const change of changes) {
    if (seen.has(change.fingerprint)) continue;
    seen.add(change.fingerprint);
    output.push(change);
  }
  return output;
}
