#!/usr/bin/env node

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { join, relative } from "node:path";
import { stdin as input, stdout as output } from "node:process";
import { createInterface } from "node:readline/promises";
import { promisify } from "node:util";
import { AdapterRegistry, defaultAdapters } from "@paper-sync/adapters";
import type { DetectedState, SyncRun } from "@paper-sync/contracts";
import { createSyncBranch, commitAll, ensureCleanWorkingTree } from "@paper-sync/gitops";
import { Command } from "commander";

const program = new Command();
const registry = new AdapterRegistry(defaultAdapters);
const execFileAsync = promisify(execFile);

type RunnerOptions = {
  project: string;
  repo: string;
  server?: string;
  actor?: string;
};

program.name("paper-sync").description("Paper Code Sync runner").version("0.1.0");

program
  .command("detect")
  .description("Run detect-only scan against local repo")
  .requiredOption("--project <projectId>", "Project identifier")
  .requiredOption("--repo <repoPath>", "Repository absolute path")
  .option("--server <url>", "Control-plane URL", "http://127.0.0.1:4200")
  .option("--json", "Print full state payload", false)
  .action(async (opts: RunnerOptions & { json: boolean }) => {
    const scan = await runLocalScan(opts.repo);
    const output = {
      projectId: opts.project,
      filesScanned: scan.filesScanned,
      frameworksDetected: scan.frameworksDetected,
      statesDetected: scan.states.length
    };
    console.log(JSON.stringify(output, null, 2));
    if (opts.json) {
      console.log(JSON.stringify(scan.states, null, 2));
    }
  });

program
  .command("propose")
  .description("Create a propose-mode sync run from local scan")
  .requiredOption("--project <projectId>", "Project identifier")
  .requiredOption("--repo <repoPath>", "Repository absolute path")
  .option("--direction <direction>", "code_to_paper or paper_to_code", "code_to_paper")
  .option("--server <url>", "Control-plane URL", "http://127.0.0.1:4200")
  .option("--actor <actor>", "Actor for audit", "runner")
  .action(async (opts: RunnerOptions & { direction: "code_to_paper" | "paper_to_code" }) => {
    const scan = await runLocalScan(opts.repo);
    const response = await request<{ syncRun: SyncRun; driftIssues: unknown[] }>(
      `${opts.server}/projects/${opts.project}/scans`,
      {
        method: "POST",
        body: JSON.stringify({
          direction: opts.direction,
          states: scan.states,
          actor: opts.actor
        })
      }
    );

    console.log(
      JSON.stringify(
        {
          syncRunId: response.syncRun.id,
          status: response.syncRun.status,
          proposedChanges: response.syncRun.proposedChanges.length,
          driftIssues: response.driftIssues.length,
          frameworksDetected: scan.frameworksDetected
        },
        null,
        2
      )
    );
  });

program
  .command("verify")
  .description("Run verification commands and attach results to a sync run")
  .requiredOption("--sync-run <syncRunId>", "Sync run identifier")
  .requiredOption("--repo <repoPath>", "Repository absolute path")
  .option("--build-cmd <command>", "Build command", "npm run build")
  .option("--test-cmd <command>", "Test command", "npm test")
  .option("--lint-cmd <command>", "Lint command", "npm run lint")
  .option("--server <url>", "Control-plane URL", "http://127.0.0.1:4200")
  .action(
    async (opts: {
      syncRun: string;
      repo: string;
      buildCmd: string;
      testCmd: string;
      lintCmd: string;
      server: string;
    }) => {
      const build = await runShellCommand(opts.repo, opts.buildCmd);
      const test = await runShellCommand(opts.repo, opts.testCmd);
      const lint = await runShellCommand(opts.repo, opts.lintCmd);

      const notes = [...build.notes, ...test.notes, ...lint.notes];

      const result = await request<{ syncRun: SyncRun }>(`${opts.server}/sync-runs/${opts.syncRun}/verification`, {
        method: "POST",
        body: JSON.stringify({
          buildPassed: build.ok,
          testsPassed: test.ok,
          lintPassed: lint.ok,
          notes
        })
      });

      console.log(
        JSON.stringify(
          {
            syncRunId: result.syncRun.id,
            verification: result.syncRun.verification
          },
          null,
          2
        )
      );
    }
  );

program
  .command("apply")
  .description("Approve and apply a sync run with PR-first git flow")
  .requiredOption("--sync-run <syncRunId>", "Sync run identifier")
  .requiredOption("--repo <repoPath>", "Repository absolute path")
  .option("--server <url>", "Control-plane URL", "http://127.0.0.1:4200")
  .option("--actor <actor>", "Actor for approval", "runner")
  .option("--yes", "Skip interactive confirmation before local git writes", false)
  .action(async (opts: { syncRun: string; repo: string; server: string; actor: string; yes: boolean }) => {
    const response = await request<{ syncRun: SyncRun }>(`${opts.server}/sync-runs/${opts.syncRun}`, {
      method: "GET"
    });

    if (response.syncRun.status !== "awaiting_approval") {
      throw new Error(`Sync run ${opts.syncRun} is not awaiting approval (status=${response.syncRun.status}).`);
    }

    const evaluation = await request<{ evaluation: { allowed: boolean; reasons: string[] } }>(
      `${opts.server}/sync-runs/${opts.syncRun}/policy-evaluation`,
      { method: "GET" }
    );
    if (!evaluation.evaluation.allowed) {
      throw new Error(
        `Sync run ${opts.syncRun} is blocked by policy: ${evaluation.evaluation.reasons.join(" | ")}`
      );
    }

    let branch: string | undefined;

    if (response.syncRun.direction === "paper_to_code") {
      await confirmLocalApply(opts.syncRun, opts.yes);
      await ensureCleanWorkingTree(opts.repo);
      branch = await createSyncBranch(opts.repo, response.syncRun.id);
      await writeApplyReport(opts.repo, response.syncRun);
      await commitAll(opts.repo, `paper-sync apply ${response.syncRun.id}`);
    }

    const approval = await request<{
      syncRun: SyncRun;
      evaluation?: { allowed: boolean; reasons: string[] };
    }>(`${opts.server}/sync-runs/${opts.syncRun}/approve`, {
      method: "POST",
      body: JSON.stringify({
        actor: opts.actor,
        decision: "approved"
      })
    });

    console.log(
      JSON.stringify(
        {
          syncRunId: approval.syncRun.id,
          status: approval.syncRun.status,
          blockedReasons: approval.syncRun.blockedReasons,
          branch
        },
        null,
        2
      )
    );
  });

program
  .command("reject")
  .description("Reject a sync run")
  .requiredOption("--sync-run <syncRunId>", "Sync run identifier")
  .option("--comment <comment>", "Rejection reason", "Rejected by runner")
  .option("--server <url>", "Control-plane URL", "http://127.0.0.1:4200")
  .option("--actor <actor>", "Actor for approval", "runner")
  .action(async (opts: { syncRun: string; comment: string; server: string; actor: string }) => {
    const result = await request<{ syncRun: SyncRun }>(`${opts.server}/sync-runs/${opts.syncRun}/approve`, {
      method: "POST",
      body: JSON.stringify({
        actor: opts.actor,
        decision: "rejected",
        comment: opts.comment
      })
    });

    console.log(
      JSON.stringify(
        {
          syncRunId: result.syncRun.id,
          status: result.syncRun.status,
          blockedReasons: result.syncRun.blockedReasons
        },
        null,
        2
      )
    );
  });

program.parseAsync().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});

async function runLocalScan(repoPath: string): Promise<{
  filesScanned: number;
  frameworksDetected: string[];
  states: DetectedState[];
}> {
  const files = await collectSourceFiles(repoPath);
  const frameworksDetected = registry.detectFrameworks(files).frameworks;

  const states: DetectedState[] = [];
  for (const file of files) {
    const absolute = join(repoPath, file);
    const source = await readFile(absolute, "utf8");
    const extracted = registry.extractStates(file, source);
    states.push(...extracted);
  }

  return {
    filesScanned: files.length,
    frameworksDetected,
    states
  };
}

async function collectSourceFiles(repoPath: string): Promise<string[]> {
  const output: string[] = [];
  const stack = [repoPath];

  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) continue;
    const entries = await readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith(".") && entry.name !== ".github") {
        continue;
      }
      if (entry.name === "node_modules" || entry.name === "dist" || entry.name === "build") {
        continue;
      }

      const absolute = join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(absolute);
      } else if (entry.isFile() && isSupportedSourceFile(entry.name)) {
        output.push(relative(repoPath, absolute));
      }
    }
  }

  return output.sort();
}

function isSupportedSourceFile(fileName: string): boolean {
  return [".swift", ".ts", ".tsx", ".jsx", ".js", ".dart", ".kt"].some((ext) => fileName.endsWith(ext));
}

async function writeApplyReport(repoPath: string, syncRun: SyncRun): Promise<void> {
  const reportDir = join(repoPath, ".paper-sync", "runs");
  await mkdir(reportDir, { recursive: true });
  const reportPath = join(reportDir, `${syncRun.id}.md`);
  const lines = [
    `# Sync Run ${syncRun.id}`,
    "",
    `- Direction: ${syncRun.direction}`,
    `- Mode: ${syncRun.mode}`,
    `- Status: ${syncRun.status}`,
    `- Proposed changes: ${syncRun.proposedChanges.length}`,
    "",
    "## Proposed Changes"
  ];

  for (const change of syncRun.proposedChanges) {
    lines.push(`- ${change.summary} (risk=${change.risk}, confidence=${change.confidence.toFixed(2)})`);
  }

  await writeFile(reportPath, `${lines.join("\n")}\n`, "utf8");
}

async function request<T>(url: string, init: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(init.headers ?? {})
    }
  });

  const json = (await response.json()) as T | { error: unknown };
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${JSON.stringify(json)}`);
  }
  return json as T;
}

async function runShellCommand(
  repoPath: string,
  command: string
): Promise<{ ok: boolean; notes: string[] }> {
  const [bin, ...args] = splitCommand(command);
  try {
    const { stdout, stderr } = await execFileAsync(bin, args, { cwd: repoPath });
    const notes = [
      `${command}: success`,
      stdout.trim().slice(0, 300),
      stderr.trim().slice(0, 300)
    ].filter(Boolean);
    return { ok: true, notes };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, notes: [`${command}: failed`, message] };
  }
}

function splitCommand(command: string): string[] {
  const trimmed = command.trim();
  if (!trimmed) return [""];
  return trimmed.split(/\s+/);
}

async function confirmLocalApply(syncRunId: string, skipPrompt: boolean): Promise<void> {
  if (skipPrompt) {
    return;
  }
  if (!input.isTTY || !output.isTTY) {
    throw new Error(
      `Sync run ${syncRunId} requires local git writes. Re-run with --yes to confirm in non-interactive mode.`
    );
  }

  const rl = createInterface({ input, output });
  try {
    const answer = (
      await rl.question(
        `Sync run ${syncRunId} will create a branch and commit local changes. Continue? [y/N] `
      )
    )
      .trim()
      .toLowerCase();

    if (answer !== "y" && answer !== "yes") {
      throw new Error("Apply cancelled by user.");
    }
  } finally {
    rl.close();
  }
}
