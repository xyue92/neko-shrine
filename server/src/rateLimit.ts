import type { DB } from "./db";

export const DAILY_PLAQUE_LIMIT = 3; // per ip-hash per day
export const PER_MINUTE_LIMIT = 5; // plaque requests per ip-hash per minute

// In-memory sliding window for the per-minute cap (resets on restart — fine
// for an MVP; the daily cap is enforced from the durable DB below).
const recentRequests = new Map<string, number[]>();

/** Returns true if this request is within the per-minute budget (and records it). */
export function allowPerMinute(ipHash: string, now = Date.now()): boolean {
  const windowStart = now - 60_000;
  const times = (recentRequests.get(ipHash) ?? []).filter((t) => t > windowStart);
  if (times.length >= PER_MINUTE_LIMIT) {
    recentRequests.set(ipHash, times);
    return false;
  }
  times.push(now);
  recentRequests.set(ipHash, times);
  return true;
}

/** How many plaques this ip-hash has created since UTC midnight today. */
export function dailyPlaqueCount(db: DB, ipHash: string): number {
  const dayStart = new Date();
  dayStart.setUTCHours(0, 0, 0, 0);
  const row = db
    .prepare(
      "select count(*) as c from plaque where ip_hash = ? and created_at >= ?"
    )
    .get(ipHash, dayStart.toISOString()) as { c: number };
  return row.c;
}

/** Test/maintenance helper. */
export function resetRateLimits(): void {
  recentRequests.clear();
}
