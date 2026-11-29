import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));

// --- Blocklist (loaded once; comments and blank lines ignored) ------------
const blocklist: string[] = readFileSync(join(__dirname, "blocklist.txt"), "utf8")
  .split("\n")
  .map((l) => l.trim())
  .filter((l) => l.length > 0 && !l.startsWith("#"))
  .map((l) => l.toLowerCase());

export function isBlocked(text: string): boolean {
  const t = text.toLowerCase();
  return blocklist.some((w) => t.includes(w));
}

// --- Character rules ------------------------------------------------------
// Allow CJK, kana, latin letters, digits, spaces and a small set of
// friendly punctuation. Everything else is rejected.
const ALLOWED =
  /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}a-zA-Z0-9·・ー—\-_.．。，,、！!？?～~\s]+$/u;

// Patterns we never allow (URLs, emails, phone-like runs, contact handles).
const URL_RE = /(https?:\/\/|www\.|\.(com|cn|net|org|io|co|me|xyz|top|vip|shop|wang)\b)/i;
const EMAIL_RE = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const PHONE_RE = /\d[\d\s-]{5,}\d/; // 7+ digits, possibly spaced/dashed
const CONTACT_RE =
  /(微信|weixin|wechat|vx|v信|＋v|加v|扣扣|telegram|whatsapp|\bline\b)/i;

export interface FieldResult {
  ok: boolean;
  value: string; // trimmed value when ok
  reason?: string;
}

/**
 * Validate + sanitize one short free-text field (cat name / owner name).
 * 1–10 characters after trimming; allowed charset only; no URLs/contacts;
 * not in the blocklist.
 */
export function validateField(label: string, raw: unknown): FieldResult {
  if (typeof raw !== "string") {
    return { ok: false, value: "", reason: `${label}缺失` };
  }
  const value = raw.trim();
  const len = [...value].length; // count code points, not UTF-16 units

  if (len < 1) return { ok: false, value, reason: `${label}不能为空` };
  if (len > 10) return { ok: false, value, reason: `${label}最多 10 个字符` };
  if (!ALLOWED.test(value))
    return { ok: false, value, reason: `${label}含有不允许的字符` };
  if (URL_RE.test(value) || EMAIL_RE.test(value) || PHONE_RE.test(value) || CONTACT_RE.test(value))
    return { ok: false, value, reason: `${label}不能包含网址、电话或联系方式` };
  if (isBlocked(value)) return { ok: false, value, reason: `${label}含有屏蔽词` };

  return { ok: true, value };
}

/**
 * Like validateField, but an empty/absent value is allowed and yields "".
 * Used for the optional owner nickname.
 */
export function validateOptionalField(label: string, raw: unknown): FieldResult {
  if (raw === undefined || raw === null || (typeof raw === "string" && raw.trim() === "")) {
    return { ok: true, value: "" };
  }
  return validateField(label, raw);
}
