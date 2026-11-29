import { createHash, randomInt } from "node:crypto";

// Salt for hashing IPs and delete codes. Set NEKO_SALT in production.
const SALT = process.env.NEKO_SALT ?? "neko-shrine-dev-salt";

/** One-way hash of a client IP (we never store raw IPs). */
export function hashIp(ip: string): string {
  return createHash("sha256").update(`ip:${SALT}:${ip}`).digest("hex");
}

/** Hash of a delete code (plaintext is returned to the user exactly once). */
export function hashDeleteCode(code: string): string {
  return createHash("sha256").update(`del:${SALT}:${code}`).digest("hex");
}

/** Anonymous per-visitor hash for bell rings (ip + session, salted). */
export function visitorHash(ip: string, sessionId: string): string {
  return createHash("sha256").update(`v:${SALT}:${ip}:${sessionId}`).digest("hex");
}

/** A 6-digit numeric delete code, zero-padded. */
export function genDeleteCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

/** Best-effort client IP: honor a trusted proxy header, else the socket. */
export function clientIp(headers: Record<string, unknown>, socketIp: string): string {
  const xff = headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.length > 0) {
    return xff.split(",")[0]!.trim();
  }
  return socketIp || "unknown";
}
