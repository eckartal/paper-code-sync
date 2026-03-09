# Runbook

## Prerequisites
- Node.js 22+
- Git installed and available on PATH
- Local repository to scan/apply against

## Setup
```bash
npm install
npm run build
npm run test
```

## Start Services
```bash
# API
npm run -w @paper-sync/control-plane dev

# Dashboard UI
npm run dashboard
```

Default endpoints:
- Control-plane: `http://127.0.0.1:4200`
- Dashboard: `http://127.0.0.1:4300`

## First Project
Use dashboard create form or call:
```bash
curl -sS -X POST http://127.0.0.1:4200/projects \
  -H "content-type: application/json" \
  -d '{
    "name": "Decision Clarity",
    "paperWorkspaceId": "ws_1",
    "paperFileId": "file_1",
    "paperPageId": "page_1",
    "repoPath": "/abs/path/to/repo",
    "frameworks": ["swiftui"],
    "defaultBranch": "main"
  }'
```

## Runner Commands
Detect:
```bash
npx tsx apps/runner/src/cli.ts detect --project <project_id> --repo <repo_path>
```

Propose:
```bash
npx tsx apps/runner/src/cli.ts propose --project <project_id> --repo <repo_path>
```

Verify:
```bash
npx tsx apps/runner/src/cli.ts verify \
  --sync-run <sync_run_id> \
  --repo <repo_path> \
  --build-cmd "npm run build" \
  --test-cmd "npm test" \
  --lint-cmd "npm run lint"
```

Apply:
```bash
npx tsx apps/runner/src/cli.ts apply --sync-run <sync_run_id> --repo <repo_path>
```

For CI/non-interactive:
```bash
npx tsx apps/runner/src/cli.ts apply --sync-run <sync_run_id> --repo <repo_path> --yes
```

Reject:
```bash
npx tsx apps/runner/src/cli.ts reject --sync-run <sync_run_id> --comment "reason"
```

## Failure Handling
- `status=blocked` with `blockedReasons`:
  - Run `/sync-runs/:id/policy-evaluation` and inspect reasons
  - Update policy if intentional, otherwise fix proposal or verification
- `apply` fails before approval:
  - No server-side completion is recorded; fix local issue and retry
- `apply` fails after local commit but before approval response:
  - Retry approval endpoint or `apply` command with same `syncRunId`

## Data Reset
Remove local control-plane data:
```bash
rm -rf .data
```
