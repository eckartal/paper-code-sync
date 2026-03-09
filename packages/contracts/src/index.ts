import { randomUUID } from "node:crypto";
import { z } from "zod";

export const FrameworkSchema = z.enum([
  "swiftui",
  "react",
  "nextjs",
  "flutter",
  "compose",
  "unknown"
]);

export type Framework = z.infer<typeof FrameworkSchema>;

export const AdapterCapabilityLevelSchema = z.enum(["none", "detect", "propose", "patch"]);
export type AdapterCapabilityLevel = z.infer<typeof AdapterCapabilityLevelSchema>;

export const SyncDirectionSchema = z.enum(["code_to_paper", "paper_to_code"]);
export type SyncDirection = z.infer<typeof SyncDirectionSchema>;

export const SyncModeSchema = z.enum(["detect", "propose", "apply"]);
export type SyncMode = z.infer<typeof SyncModeSchema>;

export const SyncRunStatusSchema = z.enum([
  "pending",
  "running",
  "awaiting_approval",
  "completed",
  "blocked",
  "failed"
]);
export type SyncRunStatus = z.infer<typeof SyncRunStatusSchema>;

export const ChangeRiskSchema = z.enum(["low", "medium", "high"]);
export type ChangeRisk = z.infer<typeof ChangeRiskSchema>;

export const CodeAnchorSchema = z.object({
  filePath: z.string(),
  symbol: z.string(),
  stateKey: z.string().optional()
});
export type CodeAnchor = z.infer<typeof CodeAnchorSchema>;

export const MappingLinkSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  paperNodeId: z.string(),
  codeAnchor: CodeAnchorSchema,
  framework: FrameworkSchema,
  confidence: z.number().min(0).max(1),
  createdAt: z.string(),
  updatedAt: z.string(),
  invalidatedAt: z.string().optional(),
  notes: z.string().optional()
});
export type MappingLink = z.infer<typeof MappingLinkSchema>;

export const ProjectSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  paperWorkspaceId: z.string(),
  paperFileId: z.string(),
  paperPageId: z.string(),
  repoPath: z.string(),
  frameworks: z.array(FrameworkSchema),
  defaultBranch: z.string(),
  createdAt: z.string(),
  updatedAt: z.string()
});
export type Project = z.infer<typeof ProjectSchema>;

export const ProposedChangeSchema = z.object({
  id: z.string(),
  summary: z.string(),
  direction: SyncDirectionSchema,
  risk: ChangeRiskSchema,
  confidence: z.number().min(0).max(1),
  paperNodeId: z.string().optional(),
  codeAnchor: CodeAnchorSchema.optional(),
  fingerprint: z.string()
});
export type ProposedChange = z.infer<typeof ProposedChangeSchema>;

export const DetectedStateSchema = z.object({
  id: z.string(),
  framework: FrameworkSchema,
  filePath: z.string(),
  symbol: z.string(),
  stateKey: z.string().optional(),
  route: z.string().optional(),
  screenName: z.string().optional()
});
export type DetectedState = z.infer<typeof DetectedStateSchema>;

export const ScanSnapshotSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  createdAt: z.string(),
  filesScanned: z.number().int().nonnegative(),
  frameworksDetected: z.array(FrameworkSchema),
  states: z.array(DetectedStateSchema)
});
export type ScanSnapshot = z.infer<typeof ScanSnapshotSchema>;

export const VerificationResultSchema = z.object({
  buildPassed: z.boolean(),
  testsPassed: z.boolean(),
  lintPassed: z.boolean(),
  notes: z.array(z.string())
});
export type VerificationResult = z.infer<typeof VerificationResultSchema>;

export const SyncRunSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  mode: SyncModeSchema,
  direction: SyncDirectionSchema,
  status: SyncRunStatusSchema,
  startedAt: z.string(),
  finishedAt: z.string().optional(),
  createdBy: z.string(),
  proposedChanges: z.array(ProposedChangeSchema),
  blockedReasons: z.array(z.string()).default([]),
  verification: VerificationResultSchema.optional()
});
export type SyncRun = z.infer<typeof SyncRunSchema>;

export const DriftIssueSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  severity: z.enum(["low", "medium", "high"]),
  type: z.enum(["unmapped_state", "broken_mapping", "content_divergence", "layout_divergence"]),
  description: z.string(),
  paperNodeId: z.string().optional(),
  codeAnchor: CodeAnchorSchema.optional(),
  createdAt: z.string(),
  resolvedAt: z.string().optional()
});
export type DriftIssue = z.infer<typeof DriftIssueSchema>;

export const ApprovalDecisionSchema = z.enum(["approved", "rejected"]);
export type ApprovalDecision = z.infer<typeof ApprovalDecisionSchema>;

export const ApprovalEventSchema = z.object({
  id: z.string(),
  syncRunId: z.string(),
  actor: z.string(),
  decision: ApprovalDecisionSchema,
  comment: z.string().optional(),
  createdAt: z.string()
});
export type ApprovalEvent = z.infer<typeof ApprovalEventSchema>;

export const PolicyConfigSchema = z.object({
  minConfidenceToApply: z.number().min(0).max(1).default(0.85),
  blockedPathPatterns: z.array(z.string()).default([]),
  requireVerificationForApply: z.boolean().default(true),
  disallowDirectMainWrites: z.boolean().default(true)
});
export type PolicyConfig = z.infer<typeof PolicyConfigSchema>;

export const CreateProjectInputSchema = ProjectSchema.pick({
  name: true,
  paperWorkspaceId: true,
  paperFileId: true,
  paperPageId: true,
  repoPath: true,
  frameworks: true,
  defaultBranch: true
});
export type CreateProjectInput = z.infer<typeof CreateProjectInputSchema>;

export const CreateSyncRunInputSchema = z.object({
  mode: SyncModeSchema,
  direction: SyncDirectionSchema,
  createdBy: z.string().min(1)
});
export type CreateSyncRunInput = z.infer<typeof CreateSyncRunInputSchema>;

export const ApproveSyncRunInputSchema = z.object({
  actor: z.string().min(1),
  decision: ApprovalDecisionSchema,
  comment: z.string().optional()
});
export type ApproveSyncRunInput = z.infer<typeof ApproveSyncRunInputSchema>;

export const AdapterCapabilitySchema = z.object({
  framework: FrameworkSchema,
  detect: AdapterCapabilityLevelSchema,
  extractStates: AdapterCapabilityLevelSchema,
  patch: AdapterCapabilityLevelSchema,
  notes: z.string().optional()
});
export type AdapterCapability = z.infer<typeof AdapterCapabilitySchema>;

export function nowIso(): string {
  return new Date().toISOString();
}

export function newId(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}
