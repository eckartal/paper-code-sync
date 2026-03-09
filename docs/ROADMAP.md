# Product Roadmap

## Phase 1: Core Sync Engine
- Contract schemas for projects, mappings, sync runs, drift, policy, approvals
- Control-plane API with persistence and audit
- Runner commands: detect, propose, verify, apply, reject
- Baseline adapters for SwiftUI/React/Flutter/Compose

## Phase 2: Operator Experience
- Dashboard for project management and policy controls
- Approval and rejection actions with policy evaluation visibility
- Drift and run status observability

## Phase 3: Reliability and Safety
- Expanded lifecycle tests
- Policy hardening (confidence, verification, blocked paths)
- Git-safe apply flow with confirmation guard

## Phase 4: Team and Enterprise
- Multi-user auth and role-based approvals
- Webhooks and CI integrations
- SSO, audit export, retention controls
- Hosted control-plane and private deployment options

## Phase 5: Advanced Intelligence
- Better semantic mapping confidence models
- Incremental diff-based patch generation
- Conflict-aware merge and auto-rollback strategy
- Adapter SDK for community and partner extensions
