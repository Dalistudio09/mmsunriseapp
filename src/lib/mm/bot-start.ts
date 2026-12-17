import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { getSql } from "@/lib/db";
import { RULES_TEXT } from "./rules";
import { platformBotToken } from "./telegram-auth";

const WELCOME = "Добро пожаловать в Mastermind Sunrise.\nЗдесь мы вместе достигаем целей.";
const APP_URL = "https://mmsunriseapp.vercel.app";
const TOKEN_RE = /^\d+:[A-Za-z0-9_-]{20,}$/;

type HookState = { origins: Set<string>; tokens: Set<string> };

function hooks(): HookState {
  const global = globalThis as typeof globalThis & { __mmBotHooks?: HookState };
  global.__mmBotHooks ??= { origins: new Set(), tokens: new Set() };
  return global.__mmBotHooks;
}

export function botSecret(token: string): string {
  return createHash("sha256").update(`mm-bot:${token}`).digest("hex");
}

export function requestOrigin(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwarded || request.headers.get("host")?.trim() || "";
  const protoHeader = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const proto =
    protoHeader ||
    (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
  if (host) return `${proto}://${host}`;
  const envUrl = process.env.BETTER_AUTH_URL?.trim();
  if (!envUrl) return "";
  try {
    return new URL(envUrl).origin;
  } catch {
    return "";
  }
}

export async function ensureWebhook(token: string, origin: string): Promise<void> {
  if (!origin.startsWith("https://") || !TOKEN_RE.test(token)) return;
  const seen = hooks().tokens;
  const key = `${origin}|${token}`;
  if (seen.has(key)) return;
  const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      url: `${APP_URL}/api/telegram`,
      secret_token: botSecret(token),
      allowed_updates: ["message"],
    }),
    signal: AbortSignal.timeout(4000),
  }).catch(() => null);
  if (!res?.ok) return;
  await fetch(`https://api.telegram.org/bot${token}/setMyCommands`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      commands: [
        { command: "app", description: "Открыть приложение" },
        { command: "rules", description: "Правила" },
        { command: "help", description: "Что умеет бот" },
      ],
    }),
    signal: AbortSignal.timeout(4000),
  }).catch(() => null);
  seen.add(key);
}

export async function ensureSavedWebhooks(origin: string): Promise<void> {
  const token = platformBotToken();
  if (!origin.startsWith("https://") || !TOKEN_RE.test(token)) return;
  const seen = hooks().origins;
  if (seen.has(origin)) return;
  await ensureWebhook(token, origin);
  if (hooks().tokens.has(`${origin}|${token}`)) seen.add(origin);
}

async function logoBlob(origin: string): Promise<Blob | null> {
  try {
    const bytes = await readFile("public/brand/logo.jpg");
    return new Blob([new Uint8Array(bytes)], { type: "image/jpeg" });
  } catch {
    /* built server may not keep public/ next to the function */
  }
  try {
    const res = await fetch(`${APP_URL}/brand/logo.jpg`, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    return new Blob([await res.arrayBuffer()], { type: "image/jpeg" });
  } catch {
    return null;
  }
}

async function sendWelcome(token: string, chatId: number, origin: string): Promise<boolean> {
  const markup = { inline_keyboard: [[{ text: "Войти в группу", web_app: { url: APP_URL } }]] };
  const logo = await logoBlob(origin);
  if (logo) {
    const form = new FormData();
    form.set("chat_id", String(chatId));
    form.set("caption", WELCOME);
    form.set("reply_markup", JSON.stringify(markup));
    form.set("photo", logo, "logo.jpg");
    try {
      const res = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(8000),
      });
      const data = (await res.json()) as { ok?: boolean };
      if (data.ok) return true;
    } catch {
      /* try the text-only path below */
    }
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: WELCOME, reply_markup: markup }),
      signal: AbortSignal.timeout(4000),
    });
    const data = (await res.json()) as { ok?: boolean };
    return Boolean(data.ok);
  } catch {
    return false;
  }
}

type TgUpdate = {
  message?: {
    text?: string;
    chat?: { id?: number; type?: string };
    from?: { id?: number };
  };
};

const HELP =
  "Mastermind sunrise\n/app — открыть приложение\n/rules — правила\nПлан на неделю сдаётся в понедельник до 20:00 по времени Караганды. Отчёт — в субботу.";

export async function handleTelegramUpdate(request: Request): Promise<Response> {
  const token = platformBotToken();
  if (!TOKEN_RE.test(token)) return new Response("unauthorized", { status: 401 });
  const secret = request.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!secret || secret !== botSecret(token)) return new Response("unauthorized", { status: 401 });

  let update: TgUpdate;
  try {
    update = (await request.json()) as TgUpdate;
  } catch {
    return new Response("ok");
  }
  const text = update.message?.text?.trim() ?? "";
  const chatId = update.message?.chat?.id;
  const fromId = update.message?.from?.id;
  if (!chatId) return new Response("ok");
  const command = text.split(/\s+/)[0]?.split("@")[0] ?? "";
  if (fromId && (update.message?.chat?.type === "private" || fromId === chatId)) {
    const sql = await getSql();
    await sql`
      insert into bot_starts (telegram_id) values (${String(fromId)})
      on conflict (telegram_id) do update set started_at = bot_starts.started_at
    `;
  }
  const origin = requestOrigin(request);
  if (command === "/start" || command === "/app") {
    await sendWelcome(token, chatId, origin);
    return new Response("ok");
  }
  if (command === "/help") {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: HELP }),
      signal: AbortSignal.timeout(4000),
    }).catch(() => null);
    return new Response("ok");
  }
  if (command === "/rules") {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: RULES_TEXT.slice(0, 4000) }),
      signal: AbortSignal.timeout(4000),
    }).catch(() => null);
  }
  return new Response("ok");
}
