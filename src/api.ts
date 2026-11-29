import type { PlaqueData, PetStatus } from "./scene/plaque";

// Frontend API client. In dev, Vite proxies /api → http://localhost:8787.

export interface CurrentTorii {
  torii: { idx: number; capacity: number };
  occupiedSlots: number[];
}

export interface CreatedPlaque {
  plaque: { id: string } & PlaqueData;
  toriiIdx: number;
  slot: number;
  deleteCode: string;
}

export interface SubmitInput {
  petName: string;
  ownerName: string;
  petStatus: PetStatus;
  toriiIdx: number; // which gate the chosen slot is on
  slot: number; // the exact block the visitor clicked
  sessionId?: string;
}

async function asJson<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || `请求失败 (${res.status})`);
  return data;
}

/** fetch wrapper that turns a network failure into a readable message. */
async function request(input: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch {
    throw new Error("连接服务器失败，请确认后端已启动（server/ npm run dev）");
  }
}

export async function fetchCurrentTorii(): Promise<CurrentTorii> {
  return asJson<CurrentTorii>(await request("/api/torii/current"));
}

export async function fetchPlaques(
  idx: number,
  offset = 0,
  limit = 50
): Promise<{ plaques: ({ id: string } & PlaqueData)[]; total: number }> {
  const res = await request(`/api/torii/${idx}/plaques?offset=${offset}&limit=${limit}`);
  return asJson(res);
}

export async function createPlaque(input: SubmitInput): Promise<CreatedPlaque> {
  const res = await request("/api/plaques", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  return asJson<CreatedPlaque>(res);
}

export async function deletePlaque(id: string, deleteCode: string): Promise<void> {
  const res = await request(`/api/plaques/${id}`, {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ deleteCode }),
  });
  await asJson(res);
}
