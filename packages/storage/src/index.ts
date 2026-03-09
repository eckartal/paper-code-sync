import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type {
  ApprovalEvent,
  PolicyConfig,
  DriftIssue,
  MappingLink,
  Project,
  SyncRun
} from "@paper-sync/contracts";

export type DatabaseShape = {
  projects: Project[];
  mappings: MappingLink[];
  syncRuns: SyncRun[];
  driftIssues: DriftIssue[];
  approvals: ApprovalEvent[];
  policyByProject: Record<string, PolicyConfig>;
};

const EMPTY_DB: DatabaseShape = {
  projects: [],
  mappings: [],
  syncRuns: [],
  driftIssues: [],
  approvals: [],
  policyByProject: {}
};

export class JsonStore {
  constructor(private readonly filePath: string) {}

  async read(): Promise<DatabaseShape> {
    try {
      const raw = await readFile(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as Partial<DatabaseShape>;
      return {
        projects: parsed.projects ?? [],
        mappings: parsed.mappings ?? [],
        syncRuns: parsed.syncRuns ?? [],
        driftIssues: parsed.driftIssues ?? [],
        approvals: parsed.approvals ?? [],
        policyByProject: parsed.policyByProject ?? {}
      };
    } catch {
      return { ...EMPTY_DB };
    }
  }

  async write(data: DatabaseShape): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    await writeFile(this.filePath, JSON.stringify(data, null, 2), "utf8");
  }
}

export class Repository {
  constructor(private readonly store: JsonStore) {}

  async listProjects(): Promise<Project[]> {
    const db = await this.store.read();
    return db.projects;
  }

  async createProject(project: Project): Promise<Project> {
    const db = await this.store.read();
    db.projects.push(project);
    await this.store.write(db);
    return project;
  }

  async getProject(projectId: string): Promise<Project | undefined> {
    const db = await this.store.read();
    return db.projects.find((project) => project.id === projectId);
  }

  async updateProject(projectId: string, updater: (project: Project) => Project): Promise<Project | undefined> {
    const db = await this.store.read();
    const index = db.projects.findIndex((project) => project.id === projectId);
    if (index < 0) {
      return undefined;
    }
    db.projects[index] = updater(db.projects[index]);
    await this.store.write(db);
    return db.projects[index];
  }

  async listMappings(projectId: string): Promise<MappingLink[]> {
    const db = await this.store.read();
    return db.mappings.filter((mapping) => mapping.projectId === projectId);
  }

  async saveMappings(projectId: string, mappings: MappingLink[]): Promise<MappingLink[]> {
    const db = await this.store.read();
    db.mappings = db.mappings.filter((mapping) => mapping.projectId !== projectId).concat(mappings);
    await this.store.write(db);
    return mappings;
  }

  async listSyncRuns(projectId: string): Promise<SyncRun[]> {
    const db = await this.store.read();
    return db.syncRuns.filter((run) => run.projectId === projectId);
  }

  async createSyncRun(syncRun: SyncRun): Promise<SyncRun> {
    const db = await this.store.read();
    db.syncRuns.push(syncRun);
    await this.store.write(db);
    return syncRun;
  }

  async getSyncRun(syncRunId: string): Promise<SyncRun | undefined> {
    const db = await this.store.read();
    return db.syncRuns.find((run) => run.id === syncRunId);
  }

  async updateSyncRun(syncRunId: string, updater: (run: SyncRun) => SyncRun): Promise<SyncRun | undefined> {
    const db = await this.store.read();
    const index = db.syncRuns.findIndex((run) => run.id === syncRunId);
    if (index < 0) {
      return undefined;
    }
    db.syncRuns[index] = updater(db.syncRuns[index]);
    await this.store.write(db);
    return db.syncRuns[index];
  }

  async listDriftIssues(projectId: string): Promise<DriftIssue[]> {
    const db = await this.store.read();
    return db.driftIssues.filter((issue) => issue.projectId === projectId);
  }

  async addDriftIssues(projectId: string, issues: DriftIssue[]): Promise<DriftIssue[]> {
    const db = await this.store.read();
    const filtered = db.driftIssues.filter((issue) => issue.projectId !== projectId);
    db.driftIssues = filtered.concat(issues);
    await this.store.write(db);
    return issues;
  }

  async addApproval(event: ApprovalEvent): Promise<ApprovalEvent> {
    const db = await this.store.read();
    db.approvals.push(event);
    await this.store.write(db);
    return event;
  }

  async listApprovals(syncRunId: string): Promise<ApprovalEvent[]> {
    const db = await this.store.read();
    return db.approvals.filter((event) => event.syncRunId === syncRunId);
  }

  async listApprovalsForProject(projectId: string): Promise<ApprovalEvent[]> {
    const db = await this.store.read();
    const runIds = new Set(db.syncRuns.filter((run) => run.projectId === projectId).map((run) => run.id));
    return db.approvals.filter((event) => runIds.has(event.syncRunId));
  }

  async getPolicy(projectId: string): Promise<PolicyConfig | undefined> {
    const db = await this.store.read();
    return db.policyByProject[projectId];
  }

  async setPolicy(projectId: string, policy: PolicyConfig): Promise<PolicyConfig> {
    const db = await this.store.read();
    db.policyByProject[projectId] = policy;
    await this.store.write(db);
    return policy;
  }
}
