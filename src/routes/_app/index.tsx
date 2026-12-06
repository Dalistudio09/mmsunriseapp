import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Tree } from "@/components/tree";
import { Btn, fieldClass, Field } from "@/components/ui";
import { useGroup } from "@/components/group-context";
import { useOpenMeeting } from "@/components/shell";
import { daysPhrase, formatWhen, hoursUntil, nextMeeting, stageLabel, twoGisUrl } from "@/lib/mm/format";
import { openExternal } from "@/lib/mm/telegram";
import type { Commitment } from "@/lib/mm/types";

export const Route = createFileRoute("/_app/")({ component: HomePage });

function HomePage() {
  const { state, pending, switchGroup, createCommitment, setCommitment } = useGroup();
  const openMeeting = useOpenMeeting();
  const active = state?.active;
  const [body, setBody] = useState("");
  const [goalId, setGoalId] = useState("");
  const [whyFor, setWhyFor] = useState<number | null>(null);
  const [why, setWhy] = useState("");
  if (!state || !active) return null;

  const meeting = nextMeeting(active.meetings);
  const soon = meeting ? hoursUntil(meeting.startsAt) : null;
  const canJoin = Boolean(meeting?.joinUrl) && soon != null && soon <= 0.2 && soon > -3;
  const week = active.commitments.filter((item) => item.weekKey === active.weekKey && item.userId === state.me.userId);
  const mineGoals = active.goals.filter((goal) => goal.ownerId === state.me.userId);
  const hasGoal = mineGoals.length > 0;
  const dressed = Math.max(active.progress, active.onboarded || hasGoal ? 8 : 0);
  const place = meeting?.placeId ? active.places.find((item) => item.id === meeting.placeId) : null;

  return (
    <div className="space-y-4">
      {state.groups.length > 1 ? (
        <label className="block space-y-1.5">
          <span className="text-sm font-medium">Группа</span>
          <select className={fieldClass} value={active.id} disabled={pending} onChange={(event) => void switchGroup(event.target.value)}>
            {state.groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      <article className="card space-y-3 p-4">
        <p className="text-xs font-semibold tracking-widest text-gold-deep uppercase">Ближайшая встреча</p>
        {meeting ? (
          <>
            <h2 className="font-display text-2xl text-pine">{meeting.title}</h2>
            <p className="text-sm text-ink">
              {formatWhen(meeting.startsAt)} · {daysPhrase(meeting.startsAt)}
            </p>
            <p className="text-sm text-muted">
              {meeting.format === "online" ? "Онлайн" : meeting.format === "mixed" ? "Смешанная" : "Офлайн"}
              {meeting.placeName ? ` · ${meeting.placeName}` : ""}
              {meeting.hotSeats.length ? ` · горячий стул: ${meeting.hotSeats.length}` : ""}
            </p>
            <div className="flex flex-wrap gap-2">
              {place && meeting.format !== "online" ? (
                <Btn tone="gold" onClick={() => openExternal(twoGisUrl(place))}>
                  2ГИС
                </Btn>
              ) : null}
              {meeting.joinUrl && meeting.format !== "offline" ? (
                <Btn tone="gold" disabled={!canJoin} onClick={() => openExternal(meeting.joinUrl!)}>
                  {canJoin ? "Подключиться" : "Ссылка за 10 минут"}
                </Btn>
              ) : null}
              <Btn onClick={() => openMeeting(meeting.id)}>Открыть встречу</Btn>
            </div>
          </>
        ) : (
          <p className="text-sm text-muted">
            {active.role === "curator" ? "Поставьте встречу — круг живёт от даты к дате." : "Куратор ещё не назначил встречу."}
          </p>
        )}
      </article>

      <section id="week" className="card space-y-3 p-4">
        <h2 className="font-display text-2xl text-pine">Мои обязательства на неделю</h2>
        {week.length === 0 ? <p className="text-sm text-muted">Пока пусто. Возьмите от одного до трёх.</p> : null}
        <ul className="space-y-3">
          {week.map((item) => (
            <li key={item.id} className="rounded-2xl bg-cream p-3">
              <p className="font-medium text-ink">{item.body}</p>
              <p className="text-xs text-muted">{labelStatus(item)}</p>
              {item.why ? <p className="text-sm text-muted">{item.why}</p> : null}
              {item.status === "open" ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  <Btn disabled={pending} onClick={() => void setCommitment(active.id, item.id, "done")}>
                    Сделал
                  </Btn>
                  <Btn tone="ghost" disabled={pending} onClick={() => setWhyFor(item.id)}>
                    Не получилось
                  </Btn>
                </div>
              ) : null}
              {whyFor === item.id ? (
                <form
                  className="mt-2 flex gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void setCommitment(active.id, item.id, "missed", why).then((res) => {
                      if (res.ok) {
                        setWhyFor(null);
                        setWhy("");
                      }
                    });
                  }}
                >
                  <input value={why} onChange={(event) => setWhy(event.target.value)} className={fieldClass} placeholder="Коротко, почему" maxLength={180} required />
                  <Btn type="submit" disabled={pending}>
                    Ок
                  </Btn>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
        {week.length < 3 ? (
          <form
            className="space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              void createCommitment({ groupId: active.id, body, goalId: goalId ? Number(goalId) : undefined }).then((res) => {
                if (res.ok) setBody("");
              });
            }}
          >
            <Field label="Новое обязательство">
              <input value={body} onChange={(event) => setBody(event.target.value)} className={fieldClass} maxLength={180} required />
            </Field>
            {mineGoals.length ? (
              <Field label="Связать с целью, если хотите">
                <select value={goalId} onChange={(event) => setGoalId(event.target.value)} className={fieldClass}>
                  <option value="">Без цели</option>
                  {mineGoals.map((goal) => (
                    <option key={goal.id} value={goal.id}>
                      {goal.title}
                    </option>
                  ))}
                </select>
              </Field>
            ) : null}
            <Btn type="submit" disabled={pending}>
              Беру на неделю
            </Btn>
          </form>
        ) : null}
      </section>

      <section className="card space-y-3 p-4">
        <h2 className="font-display text-2xl text-pine">Кто уже отчитался</h2>
        <ul className="flex gap-3 overflow-x-auto pb-1">
          {active.members.map((member) => {
            const person = active.people.find((item) => item.userId === member.userId);
            const items = active.commitments.filter((item) => item.userId === member.userId && item.weekKey === active.weekKey);
            const reported = items.length > 0 && items.every((item) => item.status !== "open");
            const partial = items.some((item) => item.status !== "open");
            return (
              <li key={member.userId} className="w-16 shrink-0 text-center">
                <Face name={member.displayName} photo={person?.photoUrl ?? null} mark={reported ? "да" : partial ? "…" : ""} />
                <p className="mt-1 truncate text-xs text-muted">{member.displayName.split(" ")[0]}</p>
              </li>
            );
          })}
        </ul>
        {active.members.length === 0 ? <p className="text-sm text-muted">В круге пока никого.</p> : null}
      </section>

      <article className="card overflow-hidden">
        <Tree progress={dressed} />
        <div className="space-y-3 px-4 pt-2 pb-4">
          <div>
            <p className="font-display text-5xl text-pine tabular-nums">{active.progress}%</p>
            <p className="text-sm text-muted">
              {active.progress === 0 ? "Первая игрушка за первую цель" : stageLabel(active.progress)}
            </p>
          </div>
          <Gifts
            hasGoal={hasGoal}
            hasCommit={week.length > 0}
            openCommit={week.some((item) => item.status === "open")}
            solo={active.members.length < 2}
            curator={active.role === "curator"}
          />
        </div>
      </article>

      {active.chatUrl ? (
        <button type="button" className="card flex min-h-14 w-full items-center justify-between px-4 text-left" onClick={() => openExternal(active.chatUrl!)}>
          <span>
            <span className="block font-medium text-pine">Чат группы</span>
            <span className="text-sm text-muted">Основной разговор — там</span>
          </span>
          <span className="text-sm font-semibold text-gold-deep">Открыть</span>
        </button>
      ) : null}
    </div>
  );
}

function labelStatus(item: Commitment) {
  if (item.status === "done") return "сделано";
  if (item.status === "missed") return "не получилось";
  return "в работе";
}

function Face({ name, photo, mark }: { name: string; photo: string | null; mark: string }) {
  const letter = name.trim().slice(0, 1).toUpperCase() || "•";
  return (
    <span className="relative mx-auto grid size-12 place-items-center overflow-hidden rounded-full bg-pine-soft text-sm font-semibold text-pine">
      {photo ? <img src={photo} alt="" className="size-full object-cover" /> : letter}
      {mark ? (
        <span className="absolute -right-0.5 -bottom-0.5 grid size-5 place-items-center rounded-full bg-gold text-[10px] font-bold text-pine-deep">{mark}</span>
      ) : null}
    </span>
  );
}

function Gifts({
  hasGoal,
  hasCommit,
  openCommit,
  solo,
  curator,
}: {
  hasGoal: boolean;
  hasCommit: boolean;
  openCommit: boolean;
  solo: boolean;
  curator: boolean;
}) {
  const items: { to: "/" | "/goals" | "/circle"; hash?: string; label: string }[] = [
    !hasGoal ? { to: "/goals", label: "Поставь первую цель" } : null,
    !hasCommit ? { to: "/", hash: "week", label: "Возьми обязательство на неделю" } : null,
    openCommit ? { to: "/", hash: "week", label: "Отметь, что сделал" } : null,
    solo && curator ? { to: "/circle", label: "Пригласи участника" } : null,
  ].filter((item): item is { to: "/" | "/goals" | "/circle"; hash?: string; label: string } => Boolean(item));
  if (!items.length) return <p className="text-sm text-muted">Ближайшие подарки уже на ветках.</p>;
  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li key={item.label}>
          <Link to={item.to} hash={item.hash} className="flex min-h-11 items-center rounded-2xl bg-cream px-3 text-sm font-medium text-pine">
            {item.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}
