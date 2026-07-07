export type NameEntry = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
};

export type AppStatus = {
  dbPath: string;
  corestorePath: string;
  topic: string;
  peers: number;
  writable: boolean;
  baseKey: string;
  writerKey: string;
  names: NameEntry[];
};

type Request<Params, Response> = {
  params: Params;
  response: Response;
};

export type AppRequests = {
  getStatus: Request<Record<string, never>, AppStatus>;
  listNames: Request<Record<string, never>, NameEntry[]>;
  addName: Request<{ name: string }, NameEntry>;
  renameName: Request<{ id: string; name: string }, NameEntry | null>;
  deleteName: Request<{ id: string }, NameEntry | null>;
  addWriter: Request<{ key: string }, AppStatus>;
  refreshShared: Request<Record<string, never>, AppStatus>;
  joinBase: Request<{ baseKey: string }, AppStatus>;
};

export type AppRPCSchema = {
  bun: {
    requests: AppRequests;
    messages: Record<never, never>;
  };
  webview: {
    requests: Record<never, never>;
    messages: Record<never, never>;
  };
};
