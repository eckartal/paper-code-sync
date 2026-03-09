import { appendFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";

export type AuditEvent = {
  action: string;
  actor: string;
  resourceId: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
};

export class FileAuditLogger {
  constructor(private readonly filePath: string) {}

  async log(event: AuditEvent): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    await appendFile(this.filePath, `${JSON.stringify(event)}\n`, "utf8");
  }
}
