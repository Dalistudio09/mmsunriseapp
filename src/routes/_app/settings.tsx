import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { UserButton } from "@/lib/auth/gates";
import { Btn, CopyButton, fieldClass, Field } from "@/components/ui";
import { useGroup } from "@/components/group-context";
import type { Appearance } from "@/lib/mm/types";

export const Route = createFileRoute("/_app/settings")({ component: SettingsPage });

const ACCENTS: { id: Appearance["accent"]; label: string }[] = [
  { id: "pine", label: "Зелёный" },
  { id: "blue", label: "Синий" },
  { id: "wine", label: "Бордо" },
  { id: "graphite", label: "Графит" },
  { id: "gold", label: "Золото" },
  { id: "violet", label: "Фиолетовый" },
];

function SettingsPage() {
  const { state, pending, leaveGroup, saveAppearance, setCommunity, setReminders, addCustomBadge } = useGroup();
  const active = state?.active;
  const look = active?.appearance;
  const [name, setName] = useState(active?.communityName ?? "");
  const [logo, setLogo] = useState(active?.logoUrl ?? "");
  const [badge, setBadge] = useState("");
  const [hint, setHint] = useState("");
  const [condition, setCondition] = useState("first_done");
  if (!state || !active || !look) return null;
  const canBrand = state.me.platformRole === "owner" || active.role === "curator";

  function paint(patch: Partial<Appearance>) {
    if (!look) return;
    const next: Appearance = { ...look, ...patch };
    void saveAppearance({ theme: next.theme, accent: next.accent, paper: next.paper, textSize: next.textSize });
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-3xl text-pine">Настройки</h1>
        <p className="mt-1 text-sm text-muted">Оформление хранится за вашим аккаунтом и сразу меняет все экраны.</p>
      </div>
      <Link to="/rules" className="card block p-4 font-display text-xl text-pine">
        Правила мастермайнда
      </Link>
      <section className="card space-y-3 p-4">
        <h2 className="font-display text-xl text-pine">Оформление</h2>
        <Choice
          label="Тема"
          value={look.theme}
          options={[
            ["light", "Светлая"],
            ["dark", "Тёмная"],
            ["auto", "Как в Telegram"],
          ]}
          onPick={(theme) => paint({ theme: theme as Appearance["theme"] })}
        />
        <Choice
          label="Акцент"
          value={look.accent}
          options={ACCENTS.map((item) => [item.id, item.label])}
          onPick={(accent) => paint({ accent: accent as Appearance["accent"] })}
        />
        <Choice
          label="Фон"
          value={look.paper}
          options={[
            ["cream", "Бежевый"],
            ["white", "Белый"],
            ["gray", "Серый"],
          ]}
          onPick={(paper) => paint({ paper: paper as Appearance["paper"] })}
        />
        <Choice
          label="Текст"
          value={look.textSize}
          options={[
            ["normal", "Обычный"],
            ["large", "Крупный"],
          ]}
          onPick={(textSize) => paint({ textSize: textSize as Appearance["textSize"] })}
        />
      </section>
      {active.role === "curator" ? (
        <section className="card space-y-3 p-4">
          <h2 className="font-display text-xl text-pine">Напоминания бота</h2>
          <p className="text-sm text-muted">Середина недели, за сутки и за час до встречи.</p>
          <Btn tone={active.remindersOn ? "ghost" : "pine"} disabled={pending} onClick={() => void setReminders(active.id, !active.remindersOn)}>
            {active.remindersOn ? "Выключить" : "Включить"}
          </Btn>
          <Link to="/lead" className="block min-h-11 text-sm font-semibold text-gold-deep">
            Кабинет куратора
          </Link>
        </section>
      ) : null}
      {canBrand ? (
        <form
          className="card space-y-3 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            void setCommunity({ groupId: active.id, name, logoUrl: logo });
          }}
        >
          <h2 className="font-display text-xl text-pine">Название сообщества</h2>
          <Field label="Как круг называется в шапке">
            <input value={name} onChange={(event) => setName(event.target.value)} className={fieldClass} maxLength={48} />
          </Field>
          <Field label="Ссылка на логотип">
            <input value={logo} onChange={(event) => setLogo(event.target.value)} className={fieldClass} maxLength={300} placeholder="https://" />
          </Field>
          <Btn type="submit" disabled={pending}>
            Сохранить
          </Btn>
        </form>
      ) : null}
      {canBrand ? (
        <form
          className="card space-y-3 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            void addCustomBadge({ groupId: active.id, title: badge, hint, condition }).then((res) => {
              if (res.ok) setBadge("");
            });
          }}
        >
          <h2 className="font-display text-xl text-pine">Своё достижение</h2>
          <Field label="Название">
            <input value={badge} onChange={(event) => setBadge(event.target.value)} className={fieldClass} maxLength={40} required />
          </Field>
          <Field label="Как получить">
            <input value={hint} onChange={(event) => setHint(event.target.value)} className={fieldClass} maxLength={120} />
          </Field>
          <Field label="Условие">
            <select value={condition} onChange={(event) => setCondition(event.target.value)} className={fieldClass}>
              <option value="first_done">Первое выполненное обязательство</option>
              <option value="clean_week">Неделя без пропусков</option>
              <option value="five_meetings">Пять встреч</option>
              <option value="ten_done">Десять обязательств</option>
              <option value="hot_seat">Горячий стул</option>
              <option value="bookworm">Три книги</option>
              <option value="breath">Десять практик</option>
            </select>
          </Field>
          <Btn type="submit" disabled={pending}>
            Добавить на полку
          </Btn>
        </form>
      ) : null}
      <section className="card space-y-3 p-4">
        <p className="text-sm text-muted">Ваш ID для куратора</p>
        <p className="font-display text-2xl tracking-widest text-pine">{state.me.friendCode}</p>
        <CopyButton value={state.me.friendCode} label="Скопировать ID" />
        <div className="account-slot">
          <UserButton />
        </div>
        {active.role === "member" ? (
          <button type="button" className="min-h-11 text-sm font-semibold text-gold-deep" disabled={pending} onClick={() => void leaveGroup(active.id)}>
            Выйти из группы
          </button>
        ) : null}
      </section>
    </div>
  );
}

function Choice({
  label,
  value,
  options,
  onPick,
}: {
  label: string;
  value: string;
  options: (string[] | readonly [string, string])[];
  onPick: (value: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium">{label}</p>
      <div className="flex flex-wrap gap-2">
        {options.map(([id, title]) => (
          <button
            key={id}
            type="button"
            aria-pressed={value === id}
            className={`min-h-11 rounded-full px-3 text-sm font-semibold ${value === id ? "bg-pine text-cream" : "border border-line bg-cream text-ink"}`}
            onClick={() => onPick(id)}
          >
            {title}
          </button>
        ))}
      </div>
    </div>
  );
}
