import { createHmac, timingSafeEqual } from "node:crypto";

export const INIT_DATA_MAX_AGE_SEC = 24 * 60 * 60;
export const OWNER_TELEGRAM_ID = "743736933";

export function platformBotToken(): string {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim() || process.env.BOT_TOKEN?.trim() || "";
  return token;
}

export type VerifiedTelegram = {
  userId: string;
  photoUrl: string;
};

export function verifyInitData(
  initData: string,
  botToken: string,
  nowMs = Date.now(),
): { ok: true; user: VerifiedTelegram } | { ok: false; error: string } {
  if (!botToken) return { ok: false, error: "Бот не настроен" };
  if (!initData || initData.length > 4096) return { ok: false, error: "Нет подписи Telegram" };
  const params = new URLSearchParams(initData);
  const hash = params.get("hash") ?? "";
  if (!/^[0-9a-f]{64}$/i.test(hash)) return { ok: false, error: "Нет подписи Telegram" };
  const pairs: string[] = [];
  for (const [key, value] of params.entries()) {
    if (key === "hash") continue;
    pairs.push(`${key}=${value}`);
  }
  pairs.sort();
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  const check = createHmac("sha256", secret).update(pairs.join("\n")).digest("hex");
  const left = Buffer.from(check, "hex");
  const right = Buffer.from(hash, "hex");
  if (left.length !== right.length || !timingSafeEqual(left, right)) {
    return { ok: false, error: "Подпись Telegram не сошлась" };
  }
  const authDate = Number(params.get("auth_date"));
  if (!Number.isFinite(authDate)) return { ok: false, error: "Нет времени входа" };
  const age = Math.floor(nowMs / 1000) - authDate;
  if (age > INIT_DATA_MAX_AGE_SEC || age < -60) return { ok: false, error: "Вход из Telegram устарел" };
  let user: { id?: number | string; photo_url?: string };
  try {
    user = JSON.parse(params.get("user") ?? "") as { id?: number | string; photo_url?: string };
  } catch {
    return { ok: false, error: "Нет профиля Telegram" };
  }
  const userId = String(user.id ?? "");
  if (!/^\d{5,16}$/.test(userId)) return { ok: false, error: "Нет профиля Telegram" };
  const photo = typeof user.photo_url === "string" && user.photo_url.startsWith("https://") ? user.photo_url.slice(0, 300) : "";
  return { ok: true, user: { userId, photoUrl: photo } };
}
