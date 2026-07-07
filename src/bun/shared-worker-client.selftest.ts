import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SharedWorkerClient } from "./shared-worker-client";
import { NameStorage } from "./storage";

const root = await mkdtemp(join(tmpdir(), "favorea-shared-worker-client-"));
const dbPath = join(root, "favorea.sqlite");
const corestorePath = join(root, "corestore");
const storage = new NameStorage(dbPath);
let client: SharedWorkerClient | null = null;
const dbPath2 = join(root, "favorea-joined.sqlite");
const corestorePath2 = join(root, "joined-corestore");
const storage2 = new NameStorage(dbPath2);
let client2: SharedWorkerClient | null = null;

try {
  client = new SharedWorkerClient({ dbPath, corestorePath, storage, enableSwarm: false });
  await client.ready();
  const ada = await client.addName("Ada");
  const grace = await client.renameName(ada.id, "Grace");
  assert.equal(grace?.name, "Grace");
  await client.deleteName(ada.id);

  assert.equal(storage.listNames().length, 0);
  const tombstones = storage.listNames({ includeDeleted: true });
  assert.equal(tombstones.length, 1);
  assert.equal(tombstones[0]?.id, ada.id);
  assert.ok(tombstones[0]?.deletedAt, "SQLite projection should retain deleted tombstone");

  const baseKey = (await client.status()).baseKey;
  client2 = new SharedWorkerClient({
    dbPath: dbPath2,
    corestorePath: corestorePath2,
    storage: storage2,
    bootstrapKey: baseKey,
    enableSwarm: false,
  });
  await client2.ready();
  const joinedStatus = await client2.status();
  assert.equal(joinedStatus.baseKey, baseKey);
  assert.equal(joinedStatus.writable, false);
} finally {
  await client?.close().catch(() => {});
  storage.close();
  await client2?.close().catch(() => {});
  storage2.close();
  await rm(root, { recursive: true, force: true }).catch(() => {});
}

console.log("shared-worker client selftest passed");
