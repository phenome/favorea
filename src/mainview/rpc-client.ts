import type { AppRequests } from "../shared/rpc";

type PendingRequest = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
};

type ResponsePacket = {
  type: "response";
  id: number;
  success: boolean;
  payload?: unknown;
  error?: string;
};

declare global {
  interface Window {
    __electrobun?: {
      receiveMessageFromBun: (msg: unknown) => void;
      receiveInternalMessageFromBun?: (msg: unknown) => void;
    };
    __electrobunBunBridge?: { postMessage: (message: string) => void };
    __electrobunRpcSocketPort?: number;
    __electrobunWebviewId?: number;
    __electrobun_encrypt?: (msg: string) => Promise<{ encryptedData: string; iv: string; tag: string }>;
    __electrobun_decrypt?: (encryptedData: string, iv: string, tag: string) => Promise<string>;
  }
}

let nextRequestId = 1;
let socket: WebSocket | null = null;
const pending = new Map<number, PendingRequest>();

if (window.__electrobun) window.__electrobun.receiveMessageFromBun = handlePacket;

if (window.__electrobunRpcSocketPort && window.__electrobunWebviewId) {
  socket = new WebSocket(`ws://localhost:${window.__electrobunRpcSocketPort}/socket?webviewId=${window.__electrobunWebviewId}`);
  socket.addEventListener("message", async (event) => {
    if (typeof event.data !== "string") return;
    const packet = JSON.parse(event.data) as unknown;
    if (isEncryptedPacket(packet) && window.__electrobun_decrypt) {
      handlePacket(JSON.parse(await window.__electrobun_decrypt(packet.encryptedData, packet.iv, packet.tag)));
    } else {
      handlePacket(packet);
    }
  });
}

export function request<Method extends keyof AppRequests>(
  method: Method,
  params: AppRequests[Method]["params"],
): Promise<AppRequests[Method]["response"]> {
  const id = nextRequestId++;
  const { promise, resolve, reject } = Promise.withResolvers<AppRequests[Method]["response"]>();
  pending.set(id, { resolve: resolve as (value: unknown) => void, reject });
  sendPacket({ type: "request", id, method, params }).catch((error) => {
    pending.delete(id);
    reject(error instanceof Error ? error : new Error(String(error)));
  });
  return promise;
}

async function sendPacket(packet: { type: "request"; id: number; method: string; params: unknown }) {
  const messageText = JSON.stringify(packet);
  if (socket?.readyState === WebSocket.OPEN && window.__electrobun_encrypt) {
    const encrypted = await window.__electrobun_encrypt(messageText);
    socket.send(JSON.stringify(encrypted));
    return;
  }
  window.__electrobunBunBridge?.postMessage(messageText);
}

function handlePacket(messageData: unknown) {
  const packet = typeof messageData === "string" ? JSON.parse(messageData) : messageData;
  if (!isResponsePacket(packet)) return;
  const request = pending.get(packet.id);
  if (!request) return;
  pending.delete(packet.id);
  if (packet.success) request.resolve(packet.payload);
  else request.reject(new Error(packet.error ?? "RPC request failed"));
}

function isResponsePacket(value: unknown): value is ResponsePacket {
  if (!isRecord(value)) return false;
  return value.type === "response" && typeof value.id === "number" && typeof value.success === "boolean";
}

function isEncryptedPacket(value: unknown): value is { encryptedData: string; iv: string; tag: string } {
  if (!isRecord(value)) return false;
  return typeof value.encryptedData === "string" && typeof value.iv === "string" && typeof value.tag === "string";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object";
}
