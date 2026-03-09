# Monetization

## Problem Worth Paying For
Teams lose velocity when Paper design changes and production code diverge. Existing design-to-code tools mostly stop at one-way export and do not enforce codebase-safe, policy-gated sync loops.

## Product Capabilities to Monetize
- Mapping intelligence: Paper node <-> code anchor linkage and drift detection
- Safe apply engine: policy + verification + git-guarded apply pipeline
- Team governance: approvals, audit logs, blocked-path controls
- Framework adapters: SwiftUI, React/Next, Flutter, Compose extraction/patch logic
- Operator surface: dashboard + automation-ready runner

## Packaging Options
1. Local-first engine (license per seat/team)
- Buyers: dev agencies, product teams with security constraints
- Value: no code leaves device/network boundary
- Risk: lower recurring revenue unless paid upgrades/support

2. Managed control-plane SaaS + local runner
- Buyers: scaling teams needing central governance and analytics
- Value: recurring approvals/audit dashboards, org controls
- Revenue: subscription by active project/user/run volume

3. AI-skill distribution + paid adapter packs
- Buyers: Codex/Claude power users
- Value: quick install and workflow acceleration
- Revenue: one-time or annual skill/adaptor bundle sales

## Recommended Angle
Use a hybrid:
- Core sync runner remains local-first.
- Managed control-plane provides collaboration and governance.
- Enterprise add-ons: private deployment, SSO, compliance reporting, custom adapters.

This aligns pricing to repeated value (ongoing approvals, drift monitoring, governance), not one-off export events.

## Pricing Levers
- Active synced projects
- Number of apply runs/month
- Number of approvers/seats
- Compliance features (audit export, retention, custom policies)
- Adapter coverage (platform packs)
