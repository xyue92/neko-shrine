import type { PlaqueData, PetStatus } from "./scene/plaque";
import type { CoatKey } from "./scene/coat";
import { t } from "./i18n";

// Frontend API client.
// - In dev, VITE_API_BASE is empty → requests hit "/api/…" and Vite proxies
//   them to the local backend (http://localhost:8787).
// - On GitHub Pages, VITE_API_BASE is set at build time to the Worker URL
//   (e.g. https://neko-shrine.<you>.workers.dev), so requests go there.
const API_BASE = ((import.meta as unknown as { env?: { VITE_API_BASE?: string } }).env
  ?.VITE_API_BASE ?? "").replace(/\/$/, "");

export interface CurrentTorii {
  torii: { idx: number; capacity: number; status: "open" | "completed"; filled: number };
  occupiedSlots: number[];
}

export interface CreatedPlaque {
  plaque: { id: string } & PlaqueData;
  toriiIdx: number;
  slot: number;
  deleteCode: string;
  completed: boolean;
  blessingText: string | null;
}

export interface SubmitInput {
  petName: string;
  ownerName: string;
  petStatus: PetStatus;
  coat: CoatKey;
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
    return await fetch(API_BASE + input, init);
  } catch {
    throw new Error(t("err.network"));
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

export interface ToriiInfo {
  idx: number;
  status: "open" | "completed";
  filled: number;
  capacity: number;
  completedAt: string | null;
  blessingText: string | null;
}

export async function fetchTorii(idx: number): Promise<ToriiInfo> {
  return asJson<ToriiInfo>(await request(`/api/torii/${idx}`));
}

export interface MyToriiStatus {
  id: string;
  toriiIdx: number;
  status: "open" | "completed";
  completedAt: string | null;
}

export async function fetchMyToriiStatus(
  plaques: { id: string }[]
): Promise<MyToriiStatus[]> {
  const res = await request("/api/my/torii-status", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ plaques }),
  });
  const data = await asJson<{ toriis: MyToriiStatus[] }>(res);
  return data.toriis ?? [];
}

/** Fire-and-forget analytics event. */
export async function postEvent(name: string, sessionId: string): Promise<void> {
  try {
    await fetch(API_BASE + "/api/events", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, sessionId }),
    });
  } catch {
    /* ignore */
  }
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

/** Ring a bell (anonymous blessing) for someone's plaque. */
export async function ringBell(
  id: string,
  sessionId: string
): Promise<{ ok: boolean; already: boolean }> {
  const res = await request(`/api/plaques/${id}/bell`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sessionId }),
  });
  return asJson(res);
}

export interface BellCount {
  id: string;
  today: number;
  yesterday: number;
  total: number;
}

/** Owner-only bell counts — each plaque must carry its delete code. */
export async function fetchMyBells(
  plaques: { id: string; deleteCode: string }[],
  sessionId: string
): Promise<BellCount[]> {
  const res = await request("/api/my/bells", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ plaques, sessionId }),
  });
  const data = await asJson<{ bells: BellCount[] }>(res);
  return data.bells ?? [];
}

/** Edit a plaque's coat with its delete code (补选毛色 for legacy plaques). */
export async function patchCoat(
  id: string,
  deleteCode: string,
  coat: CoatKey
): Promise<void> {
  const res = await request(`/api/plaques/${id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ deleteCode, coat }),
  });
  await asJson(res);
}
