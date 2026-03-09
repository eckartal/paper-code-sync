import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { FileAuditLogger } from "@paper-sync/audit";
import { defaultAdapters } from "@paper-sync/adapters";
import { generateProposals } from "@paper-sync/core";
import {
  DetectedStateSchema,
  ApproveSyncRunInputSchema,
  CreateProjectInputSchema,
  CreateSyncRunInputSchema,
  DriftIssueSchema,
  MappingLinkSchema,
  PolicyConfigSchema,
  ProposedChangeSchema,
  ProjectSchema,
  SyncRunSchema,
  nowIso,
  newId
} from "@paper-sync/contracts";
import { evaluateForApply } from "@paper-sync/policy";
import { JsonStore, Repository } from "@paper-sync/storage";
import Fastify from "fastify";

export async function startServer({ port, dataDir }: { port: number; dataDir?: string }): Promise<void> {
  const resolvedDataDir = dataDir ?? join(process.cwd(), ".data");
  const app = await buildApp({ dataDir: resolvedDataDir });
  await app.listen({ port, host: "0.0.0.0" });
}

export async function buildApp({ dataDir }: { dataDir: string }) {
  await mkdir(dataDir, { recursive: true });

  const app = Fastify({ logger: true });
  const repository = new Repository(new JsonStore(join(dataDir, "db.json")));
  const audit = new FileAuditLogger(join(dataDir, "audit.log"));

  app.get("/health", async () => ({ ok: true }));

  app.get("/framework-capabilities", async () => ({
    capabilities: defaultAdapters.map((adapter) => adapter.capability)
  }));

  app.get("/projects", async () => {
    const projects = await repository.listProjects();
    return { projects };
  });

  app.post("/projects", async (request, reply) => {
    const parsed = CreateProjectInputSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten() });
    }

    const now = nowIso();
    const project = ProjectSchema.parse({
      id: newId("project"),
      ...parsed.data,
      createdAt: now,
      updatedAt: now
    });
    await repository.createProject(project);

    const defaultPolicy = PolicyConfigSchema.parse({});
    await repository.setPolicy(project.id, defaultPolicy);

    await audit.log({
      action: "project.created",
      actor: "system",
      resourceId: project.id,
      metadata: { name: project.name },
      createdAt: now
    });

    return reply.code(201).send({ project, policy: defaultPolicy });
  });

  app.get("/projects/:projectId", async (request, reply) => {
    const params = request.params as { projectId: string };
    const project = await repository.getProject(params.projectId);
    if (!project) {
      return reply.code(404).send({ error: "Project not found" });
    }
    return { project };
  });

  app.get("/projects/:projectId/mappings", async (request, reply) => {
    const params = request.params as { projectId: string };
    const project = await repository.getProject(params.projectId);
    if (!project) {
      return reply.code(404).send({ error: "Project not found" });
    }
    const mappings = await repository.listMappings(params.projectId);
    return { mappings };
  });

  app.put("/projects/:projectId/mappings", async (request, reply) => {
    const params = request.params as { projectId: string };
    const project = await repository.getProject(params.projectId);
    if (!project) {
      return reply.code(404).send({ error: "Project not found" });
    }

    const body = request.body as unknown;
    if (!Array.isArray(body)) {
      return reply.code(400).send({ error: "Body must be an array of mapping links" });
    }

    const parsed = body.map((item) => MappingLinkSchema.safeParse(item));
    const invalid = parsed.find((entry) => !entry.success);
    if (invalid && !invalid.success) {
      return reply.code(400).send({ error: invalid.error.flatten() });
    }

    const mappings = parsed.map((entry) => {
      if (!entry.success) {
        throw new Error("Unexpected parse state");
      }
      return entry.data;
    });
    await repository.saveMappings(params.projectId, mappings);

    await audit.log({
      action: "mapping.updated",
      actor: "system",
      resourceId: params.projectId,
      metadata: { count: mappings.length },
      createdAt: nowIso()
    });

    return { mappings };
  });

  app.get("/projects/:projectId/policy", async (request, reply) => {
    const params = request.params as { projectId: string };
    const project = await repository.getProject(params.projectId);
    if (!project) {
      return reply.code(404).send({ error: "Project not found" });
    }
    const policy = (await repository.getPolicy(params.projectId)) ?? PolicyConfigSchema.parse({});
    return { policy };
  });

  app.put("/projects/:projectId/policy", async (request, reply) => {
    const params = request.params as { projectId: string };
    const project = await repository.getProject(params.projectId);
    if (!project) {
      return reply.code(404).send({ error: "Project not found" });
    }
    const parsed = PolicyConfigSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten() });
    }
    const policy = await repository.setPolicy(params.projectId, parsed.data);

    await audit.log({
      action: "policy.updated",
      actor: "system",
      resourceId: params.projectId,
      createdAt: nowIso()
    });

    return { policy };
  });

  app.post("/projects/:projectId/sync-runs", async (request, reply) => {
    const params = request.params as { projectId: string };
    const project = await repository.getProject(params.projectId);
    if (!project) {
      return reply.code(404).send({ error: "Project not found" });
    }
    const parsed = CreateSyncRunInputSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten() });
    }

    const now = nowIso();
    const syncRun = SyncRunSchema.parse({
      id: newId("run"),
      projectId: params.projectId,
      mode: parsed.data.mode,
      direction: parsed.data.direction,
      status: parsed.data.mode === "detect" ? "completed" : "awaiting_approval",
      startedAt: now,
      finishedAt: parsed.data.mode === "detect" ? now : undefined,
      createdBy: parsed.data.createdBy,
      proposedChanges: [],
      blockedReasons: []
    });

    await repository.createSyncRun(syncRun);
    await audit.log({
      action: "syncRun.created",
      actor: parsed.data.createdBy,
      resourceId: syncRun.id,
      metadata: { mode: syncRun.mode, direction: syncRun.direction },
      createdAt: now
    });
    return reply.code(201).send({ syncRun });
  });

  app.post("/projects/:projectId/scans", async (request, reply) => {
    const params = request.params as { projectId: string };
    const project = await repository.getProject(params.projectId);
    if (!project) {
      return reply.code(404).send({ error: "Project not found" });
    }

    const body = request.body as { direction?: "code_to_paper" | "paper_to_code"; states?: unknown[]; actor?: string };
    if (!Array.isArray(body.states)) {
      return reply.code(400).send({ error: "states must be an array" });
    }
    const parsedStates = body.states.map((state) => DetectedStateSchema.safeParse(state));
    const invalid = parsedStates.find((entry) => !entry.success);
    if (invalid && !invalid.success) {
      return reply.code(400).send({ error: invalid.error.flatten() });
    }

    const states = parsedStates.map((entry) => {
      if (!entry.success) throw new Error("Unexpected parse state");
      return entry.data;
    });

    const mappings = await repository.listMappings(params.projectId);
    const proposal = generateProposals({
      projectId: params.projectId,
      direction: body.direction ?? "code_to_paper",
      detectedStates: states,
      mappings
    });

    const now = nowIso();
    const syncRun = SyncRunSchema.parse({
      id: newId("run"),
      projectId: params.projectId,
      mode: "propose",
      direction: body.direction ?? "code_to_paper",
      status: "awaiting_approval",
      startedAt: now,
      createdBy: body.actor ?? "system",
      proposedChanges: proposal.proposedChanges,
      blockedReasons: []
    });

    await repository.createSyncRun(syncRun);
    await repository.addDriftIssues(params.projectId, proposal.driftIssues);
    await audit.log({
      action: "scan.processed",
      actor: body.actor ?? "system",
      resourceId: syncRun.id,
      metadata: {
        states: states.length,
        proposals: proposal.proposedChanges.length,
        driftIssues: proposal.driftIssues.length
      },
      createdAt: now
    });

    return reply.code(201).send({
      syncRun,
      driftIssues: proposal.driftIssues
    });
  });

  app.get("/projects/:projectId/sync-runs", async (request, reply) => {
    const params = request.params as { projectId: string };
    const project = await repository.getProject(params.projectId);
    if (!project) {
      return reply.code(404).send({ error: "Project not found" });
    }
    const syncRuns = await repository.listSyncRuns(params.projectId);
    return { syncRuns };
  });

  app.get("/sync-runs/:syncRunId", async (request, reply) => {
    const params = request.params as { syncRunId: string };
    const syncRun = await repository.getSyncRun(params.syncRunId);
    if (!syncRun) {
      return reply.code(404).send({ error: "Sync run not found" });
    }
    const approvals = await repository.listApprovals(params.syncRunId);
    return { syncRun, approvals };
  });

  app.post("/sync-runs/:syncRunId/proposed-changes", async (request, reply) => {
    const params = request.params as { syncRunId: string };
    const syncRun = await repository.getSyncRun(params.syncRunId);
    if (!syncRun) {
      return reply.code(404).send({ error: "Sync run not found" });
    }
    const body = request.body as unknown;
    if (!Array.isArray(body)) {
      return reply.code(400).send({ error: "Body must be an array of changes" });
    }
    const parsed = body.map((item) => ProposedChangeSchema.safeParse(item));
    const invalid = parsed.find((entry) => !entry.success);
    if (invalid && !invalid.success) {
      return reply.code(400).send({ error: invalid.error.flatten() });
    }

    const proposedChanges = parsed.map((entry) => {
      if (!entry.success) {
        throw new Error("Unexpected parse state");
      }
      return entry.data;
    });

    const updated = await repository.updateSyncRun(params.syncRunId, (run) => ({
      ...run,
      proposedChanges,
      status: run.mode === "detect" ? "completed" : "awaiting_approval"
    }));

    return { syncRun: updated };
  });

  app.post("/sync-runs/:syncRunId/verification", async (request, reply) => {
    const params = request.params as { syncRunId: string };
    const syncRun = await repository.getSyncRun(params.syncRunId);
    if (!syncRun) {
      return reply.code(404).send({ error: "Sync run not found" });
    }

    const body = request.body as {
      buildPassed?: boolean;
      testsPassed?: boolean;
      lintPassed?: boolean;
      notes?: string[];
    };

    const updated = await repository.updateSyncRun(params.syncRunId, (run) => ({
      ...run,
      verification: {
        buildPassed: Boolean(body.buildPassed),
        testsPassed: Boolean(body.testsPassed),
        lintPassed: Boolean(body.lintPassed),
        notes: body.notes ?? []
      }
    }));
    return { syncRun: updated };
  });

  app.post("/sync-runs/:syncRunId/approve", async (request, reply) => {
    const params = request.params as { syncRunId: string };
    const syncRun = await repository.getSyncRun(params.syncRunId);
    if (!syncRun) {
      return reply.code(404).send({ error: "Sync run not found" });
    }
    const parsed = ApproveSyncRunInputSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten() });
    }

    const approvalEvent = {
      id: newId("approval"),
      syncRunId: params.syncRunId,
      actor: parsed.data.actor,
      decision: parsed.data.decision,
      comment: parsed.data.comment,
      createdAt: nowIso()
    };
    await repository.addApproval(approvalEvent);

    if (parsed.data.decision === "rejected") {
      const blocked = await repository.updateSyncRun(params.syncRunId, (run) => ({
        ...run,
        status: "blocked",
        blockedReasons: [...run.blockedReasons, parsed.data.comment ?? "Rejected by reviewer"],
        finishedAt: nowIso()
      }));
      return { syncRun: blocked, approval: approvalEvent };
    }

    const projectPolicy = (await repository.getPolicy(syncRun.projectId)) ?? PolicyConfigSchema.parse({});
    const evaluation = evaluateForApply(syncRun.proposedChanges, projectPolicy, syncRun.verification);

    const nextStatus = evaluation.allowed ? "completed" : "blocked";
    const updated = await repository.updateSyncRun(params.syncRunId, (run) => ({
      ...run,
      status: nextStatus,
      blockedReasons: nextStatus === "blocked" ? evaluation.reasons : run.blockedReasons,
      finishedAt: nowIso()
    }));

    await audit.log({
      action: "syncRun.approval",
      actor: parsed.data.actor,
      resourceId: params.syncRunId,
      metadata: { decision: parsed.data.decision, status: nextStatus },
      createdAt: nowIso()
    });

    return { syncRun: updated, approval: approvalEvent, evaluation };
  });

  app.get("/sync-runs/:syncRunId/policy-evaluation", async (request, reply) => {
    const params = request.params as { syncRunId: string };
    const syncRun = await repository.getSyncRun(params.syncRunId);
    if (!syncRun) {
      return reply.code(404).send({ error: "Sync run not found" });
    }
    const projectPolicy = (await repository.getPolicy(syncRun.projectId)) ?? PolicyConfigSchema.parse({});
    const evaluation = evaluateForApply(syncRun.proposedChanges, projectPolicy, syncRun.verification);
    return { evaluation };
  });

  app.get("/projects/:projectId/drift-issues", async (request, reply) => {
    const params = request.params as { projectId: string };
    const project = await repository.getProject(params.projectId);
    if (!project) {
      return reply.code(404).send({ error: "Project not found" });
    }
    const driftIssues = await repository.listDriftIssues(params.projectId);
    return { driftIssues };
  });

  app.put("/projects/:projectId/drift-issues", async (request, reply) => {
    const params = request.params as { projectId: string };
    const project = await repository.getProject(params.projectId);
    if (!project) {
      return reply.code(404).send({ error: "Project not found" });
    }
    const body = request.body as unknown;
    if (!Array.isArray(body)) {
      return reply.code(400).send({ error: "Body must be an array of drift issues" });
    }
    const parsed = body.map((item) => DriftIssueSchema.safeParse(item));
    const invalid = parsed.find((entry) => !entry.success);
    if (invalid && !invalid.success) {
      return reply.code(400).send({ error: invalid.error.flatten() });
    }
    const issues = parsed.map((entry) => {
      if (!entry.success) {
        throw new Error("Unexpected parse state");
      }
      return entry.data;
    });
    await repository.addDriftIssues(params.projectId, issues);
    return { driftIssues: issues };
  });

  app.get("/projects/:projectId/approvals", async (request, reply) => {
    const params = request.params as { projectId: string };
    const project = await repository.getProject(params.projectId);
    if (!project) {
      return reply.code(404).send({ error: "Project not found" });
    }
    const approvals = await repository.listApprovalsForProject(params.projectId);
    return { approvals };
  });

  app.get("/projects/:projectId/dashboard", async (request, reply) => {
    const params = request.params as { projectId: string };
    const project = await repository.getProject(params.projectId);
    if (!project) {
      return reply.code(404).send({ error: "Project not found" });
    }

    const syncRuns = await repository.listSyncRuns(params.projectId);
    const driftIssues = await repository.listDriftIssues(params.projectId);
    const approvals = await repository.listApprovalsForProject(params.projectId);

    const totalProposed = syncRuns.reduce((acc, run) => acc + run.proposedChanges.length, 0);
    const confidenceSum = syncRuns.reduce(
      (acc, run) => acc + run.proposedChanges.reduce((inner, change) => inner + change.confidence, 0),
      0
    );
    const completed = syncRuns.filter((run) => run.status === "completed").length;
    const blocked = syncRuns.filter((run) => run.status === "blocked").length;
    const awaiting = syncRuns.filter((run) => run.status === "awaiting_approval").length;
    const approvedCount = approvals.filter((approval) => approval.decision === "approved").length;

    return {
      project: {
        id: project.id,
        name: project.name,
        frameworks: project.frameworks
      },
      sync: {
        totalRuns: syncRuns.length,
        completedRuns: completed,
        blockedRuns: blocked,
        awaitingApprovalRuns: awaiting,
        totalProposedChanges: totalProposed,
        avgChangeConfidence: totalProposed > 0 ? confidenceSum / totalProposed : 0
      },
      approvals: {
        totalApprovals: approvals.length,
        approved: approvedCount,
        rejected: approvals.length - approvedCount,
        approvalRate: approvals.length > 0 ? approvedCount / approvals.length : 0
      },
      drift: {
        totalIssues: driftIssues.length,
        openIssues: driftIssues.filter((issue) => !issue.resolvedAt).length,
        highSeverityOpen: driftIssues.filter((issue) => !issue.resolvedAt && issue.severity === "high").length
      }
    };
  });

  return app;
}
