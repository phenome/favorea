import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SharedSession } from "./shared-session";
import { NameStorage } from "./storage";

const root = await mkdtemp(join(tmpdir(), "favorea-shared-session-"));
const storageA = new NameStorage(join(root, "a.sqlite"));
const storageB = new NameStorage(join(root, "b.sqlite"));
let a: SharedSession | null = null;
let b: SharedSession | null = null;

try {
  a = new SharedSession({
    dbPath: storageA.path,
    corestorePath: join(root, "corestore-a"),
    storage: storageA,
    enableSwarm: false,
  });
  await a.ready();
  const baseKey = (await a.status()).baseKey;

  b = new SharedSession({
    dbPath: storageB.path,
    corestorePath: join(root, "corestore-b"),
    storage: storageB,
    enableSwarm: false,
  });
  await b.ready();
  assert.notEqual((await b.status()).baseKey, baseKey);

  const joined = await b.joinBase(baseKey);
  assert.equal(joined.baseKey, baseKey);
  assert.equal(joined.writable, false);

  await assert.rejects(() => b!.joinBase("bad"), /Base key must be 64 hex characters/);
  assert.equal((await b.status()).baseKey, baseKey);
} finally {
  await a?.close().catch(() => {});
  await b?.close().catch(() => {});
  storageA.close();
  storageB.close();
  await rm(root, { recursive: true, force: true }).catch(() => {});
}

console.log("shared-session selftest passed");
