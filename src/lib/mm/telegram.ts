type TgUser = { id?: number | string; photo_url?: string };

type TgTheme = {
  bg_color?: string;
  text_color?: string;
  hint_color?: string;
  button_color?: string;
  button_text_color?: string;
  secondary_bg_color?: string;
};

type TgBack = { show: () => void; hide: () => void; onClick: (cb: () => void) => void; offClick: (cb: () => void) => void };
type TgMain = {
  setText: (text: string) => void;
  show: () => void;
  hide: () => void;
  onClick: (cb: () => void) => void;
  offClick: (cb: () => void) => void;
  enable: () => void;
  showProgress: (leave?: boolean) => void;
  hideProgress: () => void;
};

type TgWebApp = {
  ready: () => void;
  expand: () => void;
  initData?: string;
  colorScheme?: "light" | "dark";
  themeParams?: TgTheme;
  openLink?: (url: string) => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  onEvent?: (event: string, cb: () => void) => void;
  offEvent?: (event: string, cb: () => void) => void;
  BackButton?: TgBack;
  MainButton?: TgMain;
  safeAreaInset?: { top: number; bottom: number };
  contentSafeAreaInset?: { top: number; bottom: number };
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

export function readInitData(): string {
  if (typeof window === "undefined") return "";
  const data = window.Telegram?.WebApp?.initData;
  return typeof data === "string" ? data.slice(0, 4096) : "";
}

function applyTelegramTheme() {
  const tg = window.Telegram?.WebApp;
  if (!tg) return;
  const params = tg.themeParams ?? {};
  const root = document.documentElement;
  root.dataset.telegram = "1";
  if (tg.colorScheme === "dark" || tg.colorScheme === "light") root.dataset.tgScheme = tg.colorScheme;
  const top = tg.contentSafeAreaInset?.top ?? tg.safeAreaInset?.top ?? 0;
  const bottom = tg.contentSafeAreaInset?.bottom ?? tg.safeAreaInset?.bottom ?? 0;
  root.style.setProperty("--tg-safe-top", `${top}px`);
  root.style.setProperty("--tg-safe-bottom", `${bottom}px`);
  if (params.bg_color) root.style.setProperty("--tg-bg", params.bg_color);
  if (params.secondary_bg_color) root.style.setProperty("--tg-paper", params.secondary_bg_color);
  if (params.text_color) root.style.setProperty("--tg-text", params.text_color);
  if (params.hint_color) root.style.setProperty("--tg-hint", params.hint_color);
  if (params.button_color) root.style.setProperty("--tg-button", params.button_color);
  const bg = params.bg_color || (tg.colorScheme === "dark" ? "#161411" : "#f3eee4");
  try {
    tg.setHeaderColor?.(bg);
    tg.setBackgroundColor?.(bg);
  } catch {
    /* older clients reject theme colors */
  }
}

function bootTelegram() {
  const tg = window.Telegram?.WebApp;
  if (!tg) return;
  tg.ready();
  tg.expand();
  applyTelegramTheme();
  tg.onEvent?.("themeChanged", applyTelegramTheme);
  tg.onEvent?.("safeAreaChanged", applyTelegramTheme);
  tg.onEvent?.("contentSafeAreaChanged", applyTelegramTheme);
  telegramUserId();
}

export function telegramBack(on: boolean, handler: () => void) {
  const button = window.Telegram?.WebApp?.BackButton;
  if (!button) return () => {};
  if (on) {
    button.show();
    button.onClick(handler);
  } else {
    button.hide();
  }
  return () => {
    button.offClick(handler);
    if (!on) button.hide();
  };
}

export function telegramMain(text: string | null, handler: () => void) {
  const button = window.Telegram?.WebApp?.MainButton;
  if (!button) return () => {};
  if (!text) {
    button.hide();
    return () => {};
  }
  button.setText(text);
  button.show();
  button.enable();
  button.onClick(handler);
  return () => {
    button.offClick(handler);
    button.hide();
  };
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
