import { createInterface } from "node:readline";
import { stdin, stdout, stderr } from "node:process";
import { SharedNamesNode } from "./shared-names-node.mjs";

const corestorePath = process.env.FAVOREA_CORESTORE_PATH;
if (!corestorePath) {
  stderr.write("FAVOREA_CORESTORE_PATH is required\n");
  process.exit(1);
}

let shared;
let closing = false;

try {
  shared = new SharedNamesNode({
    corestorePath,
    bootstrapKey: process.env.FAVOREA_BOOTSTRAP_KEY || null,
    enableSwarm: process.env.FAVOREA_ENABLE_SWARM !== "0",
  });
  await shared.ready();
} catch (error) {
  stderr.write(`${error instanceof Error ? error.stack || error.message : String(error)}\n`);
  process.exit(1);
}

const input = createInterface({ input: stdin, crlfDelay: Infinity });
input.on("line", (line) => {
  void handleLine(line);
});
input.on("close", () => {
  void shutdown(0);
});
process.on("SIGINT", () => {
  void shutdown(0);
});
process.on("SIGTERM", () => {
  void shutdown(0);
});

async function handleLine(line) {
  let packet;
  try {
    packet = JSON.parse(line);
    const payload = await dispatch(packet.method, packet.params ?? {});
    write({ id: packet.id, success: true, payload });
  } catch (error) {
    write({ id: packet?.id, success: false, error: error instanceof Error ? error.message : String(error) });
  }
}

async function dispatch(method, params) {
  switch (method) {
    case "getStatus":
      return shared.status();
    case "listNames":
      return shared.list(false);
    case "addName": {
      requireString(params.name, "name must be a string");
      await shared.addName(params.name);
      return shared.refresh();
    }
    case "renameName": {
      requireString(params.id, "id must be a string");
      requireString(params.name, "name must be a string");
      await shared.renameName(params.id, params.name);
      return shared.refresh();
    }
    case "deleteName": {
      requireString(params.id, "id must be a string");
      await shared.deleteName(params.id);
      return shared.refresh();
    }
    case "addWriter":
      requireString(params.key, "key must be a string");
      return shared.addWriter(params.key);
    case "refreshShared":
      return shared.refresh();
    default:
      throw new Error("Unknown method");
  }
}

function requireString(value, message) {
  if (typeof value !== "string") throw new Error(message);
}

function write(packet) {
  stdout.write(`${JSON.stringify(packet)}\n`);
}

async function shutdown(code) {
  if (closing) return;
  closing = true;
  input.close();
  await shared?.close().catch((error) => stderr.write(`${error instanceof Error ? error.message : String(error)}\n`));
  process.exit(code);
}
