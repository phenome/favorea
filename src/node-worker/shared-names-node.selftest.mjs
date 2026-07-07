import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { SharedNamesNode } from "./shared-names-node.mjs";

const root = await mkdtemp(join(tmpdir(), "favorea-node-shared-names-"));
let a;
let b;
let aStream;
let bStream;

try {
  a = new SharedNamesNode({ corestorePath: join(root, "a-corestore"), enableSwarm: false });
  await a.ready();
  b = new SharedNamesNode({
    corestorePath: join(root, "b-corestore"),
    bootstrapKey: (await a.status()).baseKey,
    enableSwarm: false,
  });
  await b.ready();

  aStream = a.replicate(true);
  bStream = b.replicate(false);
  aStream.pipe(bStream).pipe(aStream);

  await a.addWriter((await b.status()).writerKey);
  await eventually("B becomes writer", async () => (await b.status()).writable);

  const ada = await a.addName("Ada");
  await eventually("B sees Ada", async () => (await b.list()).some((entry) => entry.id === ada.id && entry.name === "Ada"));

  await b.renameName(ada.id, "Grace");
  await eventually("A sees Grace", async () => (await a.list()).some((entry) => entry.id === ada.id && entry.name === "Grace"));

  await a.deleteName(ada.id);
  await eventually("active lists converge empty", async () => (await a.list()).length === 0 && (await b.list()).length === 0);

  const tombstones = await b.list(true);
  const tombstone = tombstones[0];
  assert.equal(tombstones.length, 1);
  assert.equal(tombstone?.id, ada.id);
  assert.ok(tombstone?.deletedAt, "B should retain deleted tombstone");
} finally {
  aStream?.destroy();
  bStream?.destroy();
  await b?.close().catch(() => {});
  await a?.close().catch(() => {});
  await rm(root, { recursive: true, force: true }).catch(() => {});
}

console.log("shared-names node selftest passed");

async function eventually(message, check) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    if (await check()) return;
    await sleep(50);
  }
  assert.fail(message);
}
