import { BrowserView, BrowserWindow, Utils } from "electrobun/bun";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { AppRPCSchema } from "../shared/rpc";
import { SharedSession } from "./shared-session";
import { NameStorage } from "./storage";

type RequestHandlers = {
  [Method in keyof AppRPCSchema["bun"]["requests"]]: (
    params: AppRPCSchema["bun"]["requests"][Method]["params"],
  ) => AppRPCSchema["bun"]["requests"][Method]["response"] | Promise<AppRPCSchema["bun"]["requests"][Method]["response"]>;
};

const userData = Utils.paths.userData;
mkdirSync(userData, { recursive: true });

const storage = new NameStorage(join(userData, "favorea.sqlite"));
const shared = new SharedSession({
  dbPath: storage.path,
  corestorePath: join(userData, "pear-corestore"),
  storage,
});
await shared.ready();

const requests: RequestHandlers = {
  getStatus: () => shared.status(),
  listNames: () => shared.list(),
  addName: ({ name }) => shared.addName(name),
  renameName: ({ id, name }) => shared.renameName(id, name),
  deleteName: ({ id }) => shared.deleteName(id),
  addWriter: ({ key }) => shared.addWriter(key),
  refreshShared: () => shared.refresh(),
  joinBase: ({ baseKey }) => shared.joinBase(baseKey),
};

const rpc = BrowserView.defineRPC<AppRPCSchema>({ handlers: { requests } });

const viewPath = resolveViewPath();

const mainWindow = new BrowserWindow({
  title: "favorea",
  url: pathToFileURL(viewPath).href,
  frame: { x: 0, y: 0, width: 980, height: 720 },
  rpc,
});

function resolveViewPath() {
  const packagedPath = join(import.meta.dir, "..", "views", "mainview", "index.html");
  if (existsSync(packagedPath)) return packagedPath;
  return join(process.cwd(), "src", "mainview", "index.html");
}
