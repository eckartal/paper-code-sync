# Paper Code Sync

Paper-native, state-aware, bidirectional sync platform between Paper and production code.

## Workspaces
- `apps/control-plane`: API service for projects, mappings, sync runs, approvals
- `apps/runner`: local CLI/runner for detect/propose/apply jobs
- `apps/dashboard`: operator dashboard UI for projects, policy, runs, drift
- `packages/*`: shared engines, adapters, storage, policy, audit, contracts

## Quick Start
```bash
npm install
npm run build
npm run test

# terminal 1
npm run -w @paper-sync/control-plane dev

# terminal 2
npm run dashboard
```

## Core Flow
1. Create a project in dashboard or via `POST /projects`.
2. Run local detect/propose:
```bash
npx tsx apps/runner/src/cli.ts propose \
  --project <project_id> \
  --repo <absolute_repo_path> \
  --direction code_to_paper \
  --server http://127.0.0.1:4200
```
3. Verify candidate change-set:
```bash
npx tsx apps/runner/src/cli.ts verify \
  --sync-run <sync_run_id> \
  --repo <absolute_repo_path> \
  --server http://127.0.0.1:4200
```
4. Apply (with confirmation guard for local git writes):
```bash
npx tsx apps/runner/src/cli.ts apply \
  --sync-run <sync_run_id> \
  --repo <absolute_repo_path> \
  --server http://127.0.0.1:4200
```

Use `--yes` on `apply` for non-interactive automation.

## Docs
- `docs/ARCHITECTURE.md`: system design and component contracts
- `docs/RUNBOOK.md`: operational setup and workflows
- `docs/MONETIZATION.md`: packaging and revenue model options
```
