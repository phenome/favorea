import type { NameEntry } from "./rpc";

export type WorkerStatus = {
  corestorePath: string;
  topic: string;
  peers: number;
  writable: boolean;
  baseKey: string;
  writerKey: string;
  names: NameEntry[];
  allNames: NameEntry[];
};

export type WorkerRequests = {
  getStatus: { params: Record<string, never>; response: WorkerStatus };
  listNames: { params: Record<string, never>; response: NameEntry[] };
  addName: { params: { name: string }; response: WorkerStatus };
  renameName: { params: { id: string; name: string }; response: WorkerStatus };
  deleteName: { params: { id: string }; response: WorkerStatus };
  addWriter: { params: { key: string }; response: WorkerStatus };
  refreshShared: { params: Record<string, never>; response: WorkerStatus };
};
