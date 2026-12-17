import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { Bell, MapPin, Settings, Shield, Sparkles, Sun, Target, Users } from "lucide-react";
import { initTelegram, telegramBack } from "@/lib/mm/telegram";
import { formatWhen } from "@/lib/mm/format";
import type { Appearance } from "@/lib/mm/types";
import { BootScreen } from "./boot";
import { useGroup } from "./group-context";
import { BlockedScreen, EmptyGate } from "./onboarding";
import { Btn, Flash } from "./ui";
import { Welcome } from "./welcome";
import { MeetingRoom } from "./meeting-room";

const RoomCtx = createContext<(id: number) => void>(() => {});

export function useOpenMeeting() {
  return useContext(RoomCtx);
}

const LINKS = [
  { to: "/", label: "Дом", icon: Sun, exact: true },
  { to: "/goals", label: "Цели", icon: Target, exact: false },
  { to: "/meetings", label: "Встречи", icon: MapPin, exact: false },
  { to: "/circle", label: "Круг", icon: Users, exact: false },
  { to: "/breathe", label: "Мотивация", icon: Sparkles, exact: false },
] as const;

export function Shell({ children }: { children: ReactNode }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const { state, loading, error, notice, clearFlash, refresh, markRead } = useGroup();
  const [bell, setBell] = useState(false);
  const [room, setRoom] = useState<number | null>(null);
  useLook(state?.active?.appearance);

  useEffect(() => {
    initTelegram();
  }, []);

  useEffect(() => {
    const inner = path !== "/" || room != null;
    return telegramBack(inner, () => {
      if (room != null) {
        setRoom(null);
        return;
      }
      window.history.back();
    });
  }, [path, room]);

  useEffect(() => {
    const list = state?.active?.notifications.filter((item) => !item.read) ?? [];
    const key = "mm-seen-notes";
    let seen: number[] = [];
    try {
      seen = JSON.parse(sessionStorage.getItem(key) || "[]") as number[];
    } catch {
      seen = [];
    }
    const known = new Set(seen);
    const fresh = list.filter((item) => !known.has(item.id));
    if (seen.length === 0 && list.length) {
      sessionStorage.setItem(key, JSON.stringify(list.map((item) => item.id)));
      return;
    }
    if (!fresh.length) return;
    sessionStorage.setItem(key, JSON.stringify([...known, ...fresh.map((item) => item.id)]));
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      for (const item of fresh.slice(0, 2)) new Notification(item.title, { body: item.body });
    }
  }, [state?.active?.notifications]);

  if (loading && !state) return <BootScreen label="Собираем круг…" />;
  if (!state) {
    return (
      <BootScreen
        label="Не удалось открыть"
        detail={error}
        action={
          <Btn type="button" onClick={refresh}>
            Ещё раз
          </Btn>
        }
      />
    );
  }
  if (state.me.blocked) return <BlockedScreen />;

  const joining = path.startsWith("/join");
  const ownerRoute = path.startsWith("/owner");
  const rulesRoute = path.startsWith("/rules");
  const active = state.active;
  const isOwner = state.me.platformRole === "owner";
  const showApp = Boolean(active) || joining || rulesRoute || (ownerRoute && isOwner);
  const brand = active?.communityName || "Mastermind";
  const logo = active?.logoUrl?.startsWith("https://") ? active.logoUrl : null;
  const canAccess = isOwner || active?.role === "curator";

  return (
    <RoomCtx.Provider value={setRoom}>
    <div className="mx-auto min-h-dvh max-w-xl">
      <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-line bg-cream/90 px-4 py-3 pt-[max(0.75rem,var(--tg-safe-top,env(safe-area-inset-top)))] backdrop-blur-md">
        <Link to="/" className="flex min-w-0 items-center gap-2">
          {logo ? <img src={logo} alt="" className="size-9 shrink-0 rounded-full object-cover" /> : null}
          <span className="min-w-0">
            <span className="block truncate text-xs font-semibold tracking-widest text-gold-deep uppercase">{brand}</span>
            <span className="block truncate font-display text-lg leading-none text-pine">{active?.name ?? "Группа"}</span>
          </span>
        </Link>
        <div className="flex items-center">
          <Link to="/rules" className="grid h-11 place-items-center px-2 text-xs font-semibold text-pine">
            Правила
          </Link>
          {canAccess ? (
            <Link to={isOwner ? "/owner" : "/lead"} aria-label="Доступ" className="grid h-11 w-11 place-items-center text-pine">
              <Shield className="size-5" />
            </Link>
          ) : null}
          {active ? (
            <Link to="/settings" aria-label="Настройки" className="grid h-11 w-11 place-items-center text-pine">
              <Settings className="size-5" />
            </Link>
          ) : null}
          {active ? (
            <button
              type="button"
              aria-label="Уведомления"
              className="relative grid h-11 w-11 place-items-center text-pine"
              onClick={() => {
                setBell(true);
                if (active.unread) void markRead(active.id);
              }}
            >
              <Bell className="size-5" />
              {active.unread > 0 ? (
                <span className="absolute top-1.5 right-1.5 grid min-w-5 place-items-center rounded-full bg-gold px-1 text-xs font-semibold text-pine-deep tabular-nums">
                  {active.unread > 9 ? "9+" : active.unread}
                </span>
              ) : null}
            </button>
          ) : null}
        </div>
      </header>
      <main className={`space-y-4 px-4 py-4 ${showApp && active ? "pb-28" : "pb-10"}`}>
        <Flash error={error} notice={notice} onClose={clearFlash} />
        {showApp ? children : <EmptyGate />}
      </main>
      {active && !joining ? (
        <nav className="dock fixed bottom-0 left-1/2 z-20 w-full max-w-xl -translate-x-1/2 border-t border-line bg-paper/95 backdrop-blur-md" aria-label="Разделы">
          <ul className="grid grid-cols-5">
            {LINKS.map((item) => {
              const on = item.exact ? path === item.to : path.startsWith(item.to);
              const Icon = item.icon;
              return (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    aria-current={on ? "page" : undefined}
                    className={`flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-medium ${on ? "text-pine" : "text-muted"}`}
                  >
                    <Icon className="size-5" aria-hidden="true" />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      ) : null}
      {bell && active ? (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-pine-deep/40" role="dialog" aria-modal="true" aria-label="Уведомления">
          <button type="button" className="absolute inset-0" aria-label="Закрыть" onClick={() => setBell(false)} />
          <div className="relative max-h-[70dvh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-paper p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-xl text-pine">Колокольчик</h2>
              <Btn tone="ghost" onClick={() => setBell(false)}>
                Закрыть
              </Btn>
            </div>
            <p className="mb-3 text-sm text-muted">
              Новые задания и близкие встречи появляются здесь. Браузер может напомнить, пока приложение открыто.
            </p>
            {typeof Notification !== "undefined" && Notification.permission !== "granted" ? (
              <Btn
                tone="gold"
                className="mb-4"
                onClick={() => {
                  void Notification.requestPermission();
                }}
              >
                Включить напоминания
              </Btn>
            ) : null}
            {active.notifications.length === 0 ? <p className="text-sm text-muted">Пока тихо.</p> : null}
            <ul className="space-y-2">
              {active.notifications.map((item) => (
                <li key={item.id} className="rounded-2xl bg-cream px-3 py-3">
                  <p className="font-medium text-ink">{item.title}</p>
                  <p className="text-sm text-pine">{item.body}</p>
                  <p className="mt-1 text-xs text-muted">{item.createdAt ? formatWhen(item.createdAt) : ""}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
      {active && !joining ? <Welcome /> : null}
      {room && active ? <MeetingRoom meetingId={room} onClose={() => setRoom(null)} /> : null}
    </div>
    </RoomCtx.Provider>
  );
}

function useLook(look: Appearance | undefined) {
  useEffect(() => {
    const root = document.documentElement;
    const theme = look?.theme ?? "light";
    const accent = look?.accent ?? "pine";
    const paper = look?.paper ?? "cream";
    const textSize = look?.textSize ?? "normal";
    const apply = () => {
      let resolved = theme;
      const scheme = window.Telegram?.WebApp?.colorScheme;
      if (scheme === "dark" || scheme === "light") resolved = scheme;
      else if (resolved === "auto") {
        resolved = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
      }
      root.dataset.theme = resolved;
      root.dataset.accent = accent;
      root.dataset.paper = paper;
      root.dataset.size = textSize;
    };
    apply();
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [look]);
}
