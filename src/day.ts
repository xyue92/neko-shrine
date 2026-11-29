// Calendar day in a fixed timezone (mirrors the server's DAY_TZ default), so
// the cat's daily spot is the same for everyone. A ?day=YYYY-MM-DD query param
// overrides "today" for debugging/testing.
const DAY_TZ = "Asia/Shanghai";

export function dayStr(offset = 0, base = new Date()): string {
  if (offset === 0) {
    const override = new URLSearchParams(location.search).get("day");
    if (override) return override;
  }
  const d = new Date(base.getTime() + offset * 86400000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: DAY_TZ }).format(d);
}

/** Stable 32-bit hash of a string (FNV-1a). */
export function hashStr(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
