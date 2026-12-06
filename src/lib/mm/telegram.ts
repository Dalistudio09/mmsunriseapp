type TgUser = { id?: number | string; photo_url?: string };

type TgWebApp = {
  ready: () => void;
  expand: () => void;
  openLink?: (url: string) => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  initDataUnsafe?: { user?: TgUser };
  HapticFeedback?: {
    impactOccurred: (style: "light" | "medium" | "heavy") => void;
  };
};

declare global {
  interface Window {
    Telegram?: { WebApp?: TgWebApp };
  }
}

const TELEGRAM_ID_KEY = "mm-telegram-id";

function digitsOf(id: number | string | undefined): string {
  if (typeof id === "number" && Number.isFinite(id)) return String(Math.trunc(id));
  if (typeof id === "string" && /^\d{5,16}$/.test(id)) return id;
  return "";
}

function readLiveId(): string {
  if (typeof window === "undefined") return "";
  const direct = digitsOf(window.Telegram?.WebApp?.initDataUnsafe?.user?.id);
  if (direct) return direct;
  const hash = window.location.hash.replace(/^#/, "");
  if (!hash) return "";
  try {
    const data = new URLSearchParams(hash).get("tgWebAppData");
    if (!data) return "";
    const user = new URLSearchParams(data).get("user");
    if (!user) return "";
    const parsed = JSON.parse(user) as TgUser;
    return digitsOf(parsed.id);
  } catch {
    return "";
  }
}

function rememberId(id: string) {
  if (!id || typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(TELEGRAM_ID_KEY, id);
  } catch {
    /* private mode */
  }
}

export function telegramPhotoUrl(): string {
  if (typeof window === "undefined") return "";
  const photo = window.Telegram?.WebApp?.initDataUnsafe?.user?.photo_url;
  return typeof photo === "string" && photo.startsWith("https://") ? photo.slice(0, 300) : "";
}

export function telegramUserId(): string {
  const live = readLiveId();
  if (live) {
    rememberId(live);
    return live;
  }
  if (typeof window === "undefined") return "";
  try {
    return window.sessionStorage.getItem(TELEGRAM_ID_KEY) ?? "";
  } catch {
    return "";
  }
}

if (typeof window !== "undefined") rememberId(readLiveId());

function bootTelegram() {
  const tg = window.Telegram?.WebApp;
  if (!tg) return;
  tg.ready();
  tg.expand();
  try {
    tg.setHeaderColor?.("#1e3a32");
    tg.setBackgroundColor?.("#f3eee4");
  } catch {
    /* older clients reject theme colors */
  }
  telegramUserId();
}

export function initTelegram() {
  if (typeof window === "undefined") return;
  if (window.Telegram?.WebApp) {
    bootTelegram();
    return;
  }
  const inside =
    /Telegram/i.test(navigator.userAgent) ||
    window.location.hash.includes("tgWebApp") ||
    window.location.search.includes("tgWebApp");
  if (!inside) return;
  const script = document.createElement("script");
  script.src = "https://telegram.org/js/telegram-web-app.js";
  script.async = true;
  script.onload = bootTelegram;
  document.head.appendChild(script);
}

export function openExternal(url: string) {
  const tg = window.Telegram?.WebApp;
  if (tg?.openLink) {
    tg.openLink(url);
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

export function tap(style: "light" | "medium" = "light") {
  window.Telegram?.WebApp?.HapticFeedback?.impactOccurred(style);
}
