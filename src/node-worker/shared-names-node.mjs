import Autobase from "autobase";
import Corestore from "corestore";
import Hyperbee from "hyperbee";
import Hyperswarm from "hyperswarm";

export class SharedNamesNode {
  constructor(options) {
    this.corestorePath = options.corestorePath;
    this.store = new Corestore(options.corestorePath);
    this.base = new Autobase(this.store, parseKey(options.bootstrapKey), {
      open,
      apply,
      valueEncoding: "json",
    });
    this.swarm = options.enableSwarm === false ? null : new Hyperswarm();
  }

  async ready() {
    await this.store.ready();
    await this.base.ready();
    if (this.swarm) {
      this.swarm.on("connection", (socket) => {
        this.store.replicate(socket);
      });
      this.swarm.join(this.base.discoveryKey);
    }
    await this.refresh();
  }

  async list(includeDeleted = false) {
    await this.base.update();
    return listView(this.base.view, includeDeleted);
  }

  async addName(name) {
    const now = new Date().toISOString();
    const entry = {
      id: crypto.randomUUID(),
      name: cleanName(name),
      createdAt: now,
      updatedAt: now,
    };
    await this.append({ type: "add", entry });
    return entry;
  }

  async renameName(id, name) {
    const updatedAt = new Date().toISOString();
    await this.append({ type: "rename", id, name: cleanName(name), updatedAt });
    return getName(this.base.view, id);
  }

  async deleteName(id) {
    const deletedAt = new Date().toISOString();
    await this.append({ type: "delete", id, deletedAt });
    return getName(this.base.view, id);
  }

  async addWriter(key) {
    await this.append({ type: "add-writer", key: toHex(parseRequiredKey(key)) });
    return this.refresh();
  }

  async refresh() {
    await this.base.update();
    const allNames = await this.list(true);
    return this.status(allNames.filter((entry) => !entry.deletedAt), allNames);
  }

  async status(activeNames, allNames) {
    const nextAllNames = allNames ?? (await this.list(true));
    const names = activeNames ?? nextAllNames.filter((entry) => !entry.deletedAt);
    return {
      corestorePath: this.corestorePath,
      topic: toHex(this.base.discoveryKey),
      peers: this.swarm?.connections.size ?? 0,
      writable: this.base.writable,
      baseKey: toHex(this.base.key),
      writerKey: toHex(this.base.local.key),
      names,
      allNames: nextAllNames,
    };
  }

  replicate(isInitiator) {
    return this.store.replicate(isInitiator);
  }

  async close() {
    await this.swarm?.destroy({ force: true });
    await this.base.close();
    await this.store.close();
  }

  async append(op) {
    if (!this.base.writable) throw new Error("This client is not a writer yet");
    await this.base.append(op);
    await this.base.update();
  }
}

function open(store) {
  return new Hyperbee(store.get({ name: "names-view" }), {
    extension: false,
    keyEncoding: "utf-8",
    valueEncoding: "json",
  });
}

async function apply(nodes, view, host) {
  await view.ready();
  for (const { value } of nodes) {
    if (!value) continue;
    if (value.type === "add-writer") {
      await host.addWriter(Buffer.from(value.key, "hex"), { indexer: true });
      continue;
    }

    if (value.type === "add") {
      const current = await getName(view, value.entry.id);
      if (!current?.deletedAt) {
        const index = await getIndex(view);
        await view.put(keyFor(value.entry.id), value.entry);
        if (!index.includes(value.entry.id)) await view.put("names!index", [...index, value.entry.id]);
      }
      continue;
    }

    const current = await getName(view, value.id);
    if (value.type === "rename") {
      if (current && !current.deletedAt) {
        await view.put(keyFor(value.id), { ...current, name: value.name, updatedAt: value.updatedAt });
      }
      continue;
    }

    const tombstone = current
      ? { ...current, updatedAt: value.deletedAt, deletedAt: value.deletedAt }
      : { id: value.id, name: "", createdAt: value.deletedAt, updatedAt: value.deletedAt, deletedAt: value.deletedAt };
    await view.put(keyFor(value.id), tombstone);
  }
}

async function listView(view, includeDeleted = false) {
  await view.ready();
  const names = [];
  for (const id of await getIndex(view)) {
    const entry = await getName(view, id);
    if (entry && (includeDeleted || !entry.deletedAt)) names.push(entry);
  }
  return names.sort((left, right) => left.name.localeCompare(right.name) || left.createdAt.localeCompare(right.createdAt));
}

async function getName(view, id) {
  const value = (await view.get(keyFor(id)))?.value;
  return isNameEntry(value) ? value : null;
}

async function getIndex(view) {
  const value = (await view.get("names!index"))?.value;
  return Array.isArray(value) && value.every((id) => typeof id === "string") ? value : [];
}

function isNameEntry(value) {
  return !!value && !Array.isArray(value) && typeof value.id === "string";
}

function cleanName(name) {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Name is required");
  return trimmed;
}

function keyFor(id) {
  return `name!${id}`;
}

function parseKey(key) {
  if (!key) return null;
  return parseRequiredKey(key);
}

function parseRequiredKey(key) {
  if (!/^[0-9a-fA-F]{64}$/.test(key)) throw new Error("Key must be 64 hex characters");
  return Buffer.from(key, "hex");
}

function toHex(key) {
  return Buffer.from(key).toString("hex");
}
