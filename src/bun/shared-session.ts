import type { AppStatus, NameEntry } from "../shared/rpc";
import { SharedWorkerClient } from "./shared-worker-client";
import type { NameStorage } from "./storage";

export class SharedSession {
  private client: SharedWorkerClient;

  constructor(private readonly options: {
    dbPath: string;
    corestorePath: string;
    storage: NameStorage;
    workerPath?: string;
    nodePath?: string;
    enableSwarm?: boolean;
  }) {
    this.client = this.createClient(options.storage.getMeta("baseKey"));
  }

  ready(): Promise<void> {
    return this.client.ready();
  }

  status(): Promise<AppStatus> {
    return this.client.status();
  }

  list(): Promise<NameEntry[]> {
    return this.client.list();
  }

  addName(name: string): Promise<NameEntry> {
    return this.client.addName(name);
  }

  renameName(id: string, name: string): Promise<NameEntry | null> {
    return this.client.renameName(id, name);
  }

  deleteName(id: string): Promise<NameEntry | null> {
    return this.client.deleteName(id);
  }

  addWriter(key: string): Promise<AppStatus> {
    return this.client.addWriter(key);
  }

  refresh(): Promise<AppStatus> {
    return this.client.refresh();
  }

  async joinBase(baseKey: string): Promise<AppStatus> {
    const normalizedBaseKey = baseKey.trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(normalizedBaseKey)) {
      throw new Error("Base key must be 64 hex characters");
    }

    await this.client.close();
    this.client = this.createClient(normalizedBaseKey);
    await this.client.ready();
    return this.client.status();
  }

  close(): Promise<void> {
    return this.client.close();
  }

  private createClient(bootstrapKey: string | null) {
    return new SharedWorkerClient({
      dbPath: this.options.dbPath,
      corestorePath: this.options.corestorePath,
      storage: this.options.storage,
      bootstrapKey,
      workerPath: this.options.workerPath,
      nodePath: this.options.nodePath,
      enableSwarm: this.options.enableSwarm,
    });
  }
}
