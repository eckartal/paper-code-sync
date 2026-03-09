import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "./server.js";

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (!dir) continue;
    await rm(dir, { recursive: true, force: true });
  }
});

describe("control-plane API", () => {
  async function createProject(app: Awaited<ReturnType<typeof buildApp>>): Promise<string> {
    const created = await app.inject({
      method: "POST",
      url: "/projects",
      payload: {
        name: "Demo",
        paperWorkspaceId: "ws_1",
        paperFileId: "file_1",
        paperPageId: "page_1",
        repoPath: "/tmp/repo",
        frameworks: ["react"],
        defaultBranch: "main"
      }
    });

    expect(created.statusCode).toBe(201);
    return (created.json() as { project: { id: string } }).project.id;
  }

  it("creates project and returns dashboard metrics", async () => {
    const dir = await mkdtemp(join(tmpdir(), "paper-sync-test-"));
    tempDirs.push(dir);
    const app = await buildApp({ dataDir: dir });

    const projectId = await createProject(app);

    const dashboard = await app.inject({
      method: "GET",
      url: `/projects/${projectId}/dashboard`
    });

    expect(dashboard.statusCode).toBe(200);
    const body = dashboard.json() as {
      sync: { totalRuns: number };
      drift: { totalIssues: number };
    };
    expect(body.sync.totalRuns).toBe(0);
    expect(body.drift.totalIssues).toBe(0);

    await app.close();
  });

  it("blocks approval when verification is missing and proposal confidence is below policy", async () => {
    const dir = await mkdtemp(join(tmpdir(), "paper-sync-test-"));
    tempDirs.push(dir);
    const app = await buildApp({ dataDir: dir });
    const projectId = await createProject(app);

    const scanned = await app.inject({
      method: "POST",
      url: `/projects/${projectId}/scans`,
      payload: {
        direction: "code_to_paper",
        actor: "runner",
        states: [
          {
            id: "state_1",
            framework: "react",
            filePath: "src/screens/Home.tsx",
            symbol: "HomeScreen",
            stateKey: "title"
          }
        ]
      }
    });

    expect(scanned.statusCode).toBe(201);
    const syncRunId = (scanned.json() as { syncRun: { id: string } }).syncRun.id;

    const approved = await app.inject({
      method: "POST",
      url: `/sync-runs/${syncRunId}/approve`,
      payload: {
        actor: "reviewer",
        decision: "approved"
      }
    });

    expect(approved.statusCode).toBe(200);
    const body = approved.json() as {
      syncRun: { status: string; blockedReasons: string[] };
      evaluation: { allowed: boolean; reasons: string[] };
    };

    expect(body.syncRun.status).toBe("blocked");
    expect(body.evaluation.allowed).toBe(false);
    expect(body.syncRun.blockedReasons.join(" | ")).toContain("Verification is required but missing");
    expect(body.syncRun.blockedReasons.join(" | ")).toContain("Low confidence changes detected");

    await app.close();
  });

  it("completes approval after verification passes for a high-confidence proposal", async () => {
    const dir = await mkdtemp(join(tmpdir(), "paper-sync-test-"));
    tempDirs.push(dir);
    const app = await buildApp({ dataDir: dir });
    const projectId = await createProject(app);

    const createdRun = await app.inject({
      method: "POST",
      url: `/projects/${projectId}/sync-runs`,
      payload: {
        mode: "propose",
        direction: "paper_to_code",
        createdBy: "runner"
      }
    });
    expect(createdRun.statusCode).toBe(201);
    const syncRunId = (createdRun.json() as { syncRun: { id: string } }).syncRun.id;

    const withChanges = await app.inject({
      method: "POST",
      url: `/sync-runs/${syncRunId}/proposed-changes`,
      payload: [
        {
          id: "change_1",
          summary: "Update Home title text",
          direction: "paper_to_code",
          risk: "low",
          confidence: 0.95,
          paperNodeId: "node_123",
          codeAnchor: {
            filePath: "src/screens/Home.tsx",
            symbol: "HomeScreen",
            stateKey: "title"
          },
          fingerprint: "fp_home_title"
        }
      ]
    });
    expect(withChanges.statusCode).toBe(200);

    const verification = await app.inject({
      method: "POST",
      url: `/sync-runs/${syncRunId}/verification`,
      payload: {
        buildPassed: true,
        testsPassed: true,
        lintPassed: true,
        notes: ["all checks passed"]
      }
    });
    expect(verification.statusCode).toBe(200);

    const approved = await app.inject({
      method: "POST",
      url: `/sync-runs/${syncRunId}/approve`,
      payload: {
        actor: "reviewer",
        decision: "approved"
      }
    });

    expect(approved.statusCode).toBe(200);
    const body = approved.json() as {
      syncRun: { status: string; blockedReasons: string[]; verification?: { buildPassed: boolean } };
      evaluation: { allowed: boolean; reasons: string[] };
    };

    expect(body.evaluation.allowed).toBe(true);
    expect(body.syncRun.status).toBe("completed");
    expect(body.syncRun.blockedReasons).toHaveLength(0);
    expect(body.syncRun.verification?.buildPassed).toBe(true);

    await app.close();
  });

  it("sets run to blocked when explicitly rejected", async () => {
    const dir = await mkdtemp(join(tmpdir(), "paper-sync-test-"));
    tempDirs.push(dir);
    const app = await buildApp({ dataDir: dir });
    const projectId = await createProject(app);

    const createdRun = await app.inject({
      method: "POST",
      url: `/projects/${projectId}/sync-runs`,
      payload: {
        mode: "propose",
        direction: "code_to_paper",
        createdBy: "runner"
      }
    });
    expect(createdRun.statusCode).toBe(201);
    const syncRunId = (createdRun.json() as { syncRun: { id: string } }).syncRun.id;

    const rejected = await app.inject({
      method: "POST",
      url: `/sync-runs/${syncRunId}/approve`,
      payload: {
        actor: "reviewer",
        decision: "rejected",
        comment: "Unsafe patch"
      }
    });

    expect(rejected.statusCode).toBe(200);
    const body = rejected.json() as {
      syncRun: { status: string; blockedReasons: string[] };
      approval: { decision: string };
    };

    expect(body.approval.decision).toBe("rejected");
    expect(body.syncRun.status).toBe("blocked");
    expect(body.syncRun.blockedReasons).toContain("Unsafe patch");

    await app.close();
  });
});
