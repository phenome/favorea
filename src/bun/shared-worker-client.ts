import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { AppStatus, NameEntry } from "../shared/rpc";
import type { WorkerRequests, WorkerStatus } from "../shared/worker-protocol";
import { NameStorage } from "./storage";

type Pending = {
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
};

export class SharedWorkerClient {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly dbPath: string;
  private readonly corestorePath: string;
  private readonly storage: NameStorage;
  private readonly pending = new Map<number, Pending>();
  private nextId = 1;
  private stdout = "";
  private stderr = "";
  private closedError: Error | null = null;

  constructor(options: {
    dbPath: string;
    corestorePath: string;
    storage: NameStorage;
    bootstrapKey?: string | null;
    workerPath?: string;
    nodePath?: string;
    enableSwarm?: boolean;
  }) {
    this.dbPath = options.dbPath;
    this.corestorePath = options.corestorePath;
    this.storage = options.storage;

    const workerPath = resolveWorkerPath(options.workerPath);
    const nodePath = options.nodePath ?? process.env.FAVOREA_NODE_PATH ?? "node";
    this.child = spawn(nodePath, [workerPath], {
      stdio: ["pipe", "pipe", "pipe"],
      env: {
        ...process.env,
        FAVOREA_CORESTORE_PATH: options.corestorePath,
        FAVOREA_BOOTSTRAP_KEY: options.bootstrapKey ?? "",
        FAVOREA_ENABLE_SWARM: options.enableSwarm === false ? "0" : "1",
        NODE_PATH: process.env.NODE_PATH ?? join(process.cwd(), "node_modules"),
      },
    });

    this.child.stdout.setEncoding("utf8");
    this.child.stdout.on("data", (chunk) => this.onStdout(chunk));
    this.child.stderr.setEncoding("utf8");
    this.child.stderr.on("data", (chunk) => this.onStderr(chunk));
    this.child.on("error", (error) => {
      this.rejectAll(new Error(`Failed to start Node shared worker; set FAVOREA_NODE_PATH to a Node 22+ executable: ${error.message}`));
    });
    this.child.on("exit", (code, signal) => {
      this.rejectAll(new Error(`Shared worker exited with code ${code ?? "null"} signal ${signal ?? "null"}`));
    });
  }

  async ready() {
    await this.status();
  }

  async status() {
    return this.sync(await this.request("getStatus", {}));
  }

  async list() {
    return (await this.status()).names;
  }

  async addName(name: string) {
    const before = new Set(this.storage.listNames({ includeDeleted: true }).map((entry) => entry.id));
    const status = await this.request("addName", { name });
    this.sync(status);
    const entry = status.allNames.find((entry) => !before.has(entry.id));
    if (!entry) throw new Error("Added name missing from worker status");
    return entry;
  }

  async renameName(id: string, name: string) {
    const status = await this.request("renameName", { id, name });
    this.sync(status);
    return status.allNames.find((entry) => entry.id === id) ?? null;
  }

  async deleteName(id: string) {
    const status = await this.request("deleteName", { id });
    this.sync(status);
    return status.allNames.find((entry) => entry.id === id) ?? null;
  }

  async addWriter(key: string) {
    return this.sync(await this.request("addWriter", { key }));
  }

  async refresh() {
    return this.sync(await this.request("refreshShared", {}));
  }

  async close() {
    if (this.child.exitCode !== null) return;
    const closed = new Promise<void>((resolve) => {
      this.child.once("close", () => resolve());
    });
    this.child.stdin.end();
    this.child.kill();
    await closed;
  }

  request<Method extends keyof WorkerRequests>(
    method: Method,
    params: WorkerRequests[Method]["params"],
  ): Promise<WorkerRequests[Method]["response"]> {
    if (this.closedError) return Promise.reject(this.closedError);

    const id = this.nextId++;
    const { promise, resolve, reject } = Promise.withResolvers<WorkerRequests[Method]["response"]>();
    this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject });
    this.child.stdin.write(`${JSON.stringify({ id, method, params })}\n`);
    return promise;
  }

  private sync(status: WorkerStatus): AppStatus {
    this.storage.replaceNames(status.allNames);
    this.storage.setMeta("baseKey", status.baseKey);
    return {
      dbPath: this.dbPath,
      corestorePath: this.corestorePath,
      topic: status.topic,
      peers: status.peers,
      writable: status.writable,
      baseKey: status.baseKey,
      writerKey: status.writerKey,
      names: status.names,
    };
  }

  private onStdout(chunk: string) {
    this.stdout += chunk;
    for (;;) {
      const newline = this.stdout.indexOf("\n");
      if (newline === -1) return;
      const line = this.stdout.slice(0, newline);
      this.stdout = this.stdout.slice(newline + 1);
      if (line) this.onPacket(line);
    }
  }

  private onPacket(line: string) {
    let packet: { id?: number; success?: boolean; payload?: unknown; error?: string };
    try {
      packet = JSON.parse(line);
    } catch (error) {
      this.rejectAll(error instanceof Error ? error : new Error(String(error)));
      return;
    }

    if (typeof packet.id !== "number") return;
    const pending = this.pending.get(packet.id);
    if (!pending) return;
    this.pending.delete(packet.id);
    if (packet.success) pending.resolve(packet.payload);
    else pending.reject(new Error(packet.error ?? "Shared worker request failed"));
  }

  private onStderr(chunk: string) {
    this.stderr += chunk;
    for (;;) {
      const newline = this.stderr.indexOf("\n");
      if (newline === -1) return;
      const line = this.stderr.slice(0, newline + 1);
      this.stderr = this.stderr.slice(newline + 1);
      process.stderr.write(`[shared-worker] ${line}`);
    }
  }

  private rejectAll(error: Error) {
    this.closedError = error;
    for (const pending of this.pending.values()) pending.reject(error);
    this.pending.clear();
  }
}

function resolveWorkerPath(workerPath?: string) {
  if (workerPath) return workerPath;

  const devPath = join(process.cwd(), "src", "node-worker", "shared-names-worker.mjs");
  if (existsSync(devPath)) return devPath;

  const sourcePath = join(import.meta.dir, "..", "node-worker", "shared-names-worker.mjs");
  if (existsSync(sourcePath)) return sourcePath;

  const packagedPath = join(import.meta.dir, "..", "workers", "shared-names-worker.mjs");
  if (existsSync(packagedPath)) return packagedPath;

  const buildPath = join(process.cwd(), "workers", "shared-names-worker.mjs");
  if (existsSync(buildPath)) return buildPath;

  return buildPath;
}
