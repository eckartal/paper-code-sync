# Architecture

## Goal
Keep Paper and code in sync with controlled, auditable, policy-gated change application.

## Components
- `apps/control-plane`
  - Fastify API
  - JSON persistence (`packages/storage`)
  - Policy evaluation (`packages/policy`)
  - Proposal generation (`packages/core`)
  - Audit log writer (`packages/audit`)
- `apps/runner`
  - Local repo scanner using framework adapters (`packages/adapters`)
  - Propose/verify/apply/reject commands
  - PR-first git flow (`packages/gitops`)
- `apps/dashboard`
  - Static operator UI for project creation, policy editing, run approval, and drift monitoring

## Data Model
- `Project`: Paper IDs, repo path, frameworks, default branch
- `MappingLink`: Paper node to code anchor relationship
- `SyncRun`: lifecycle state for detect/propose/apply workflows
- `ProposedChange`: candidate operation with risk/confidence/fingerprint
- `DriftIssue`: unmapped or weakly mapped divergence
- `PolicyConfig`: confidence threshold, blocked paths, verification requirement
- `ApprovalEvent`: human/agent decision trail

## Sync Lifecycle
1. Runner scans repo and extracts states.
2. Control-plane generates proposals and drift issues.
3. Policy and verification determine apply eligibility.
4. For `paper_to_code`, runner enforces clean git tree, creates branch, commits apply report.
5. Approval is recorded and sync run transitions to `completed` or `blocked`.

## Safety Controls
- Minimum confidence threshold (`minConfidenceToApply`)
- Verification requirements (build/test/lint gates)
- Blocked path patterns (`blockedPathPatterns`)
- Explicit apply confirmation for local git writes (`--yes` to bypass in automation)
- Audit log records project, mapping, and approval actions

## Storage
- Primary state: `.data/db.json`
- Audit events: `.data/audit.log`
- Apply report artifacts: `<repo>/.paper-sync/runs/<syncRunId>.md`
