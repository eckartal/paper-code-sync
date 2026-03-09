import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export async function git(args: string[], workdir: string): Promise<string> {
  const { stdout } = await execFileAsync("git", args, { cwd: workdir });
  return stdout.trim();
}

export async function ensureCleanWorkingTree(workdir: string): Promise<void> {
  const status = await git(["status", "--porcelain"], workdir);
  if (status.length > 0) {
    throw new Error("Working tree is not clean. Commit or stash changes before apply.");
  }
}

export async function createSyncBranch(workdir: string, syncRunId: string): Promise<string> {
  const branch = `paper-sync/${syncRunId.slice(0, 12)}`;
  await git(["checkout", "-b", branch], workdir);
  return branch;
}

export async function commitAll(workdir: string, message: string): Promise<void> {
  await git(["add", "-A"], workdir);
  await git(["commit", "-m", message], workdir);
}
