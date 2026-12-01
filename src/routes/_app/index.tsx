import { createFileRoute, Link } from "@tanstack/react-router";
import { UserButton } from "@/lib/auth/gates";
import { CopyButton, fieldClass } from "@/components/ui";
import { Tree } from "@/components/tree";
import { useGroup } from "@/components/group-context";
import { hoursUntil, inviteLink, nextMeeting, stageLabel, formatWhen } from "@/lib/mm/format";
import { openExternal } from "@/lib/mm/telegram";

export const Route = createFileRoute("/_app/")({ component: HomePage });

function HomePage() {
  const { state, pending, switchGroup, leaveGroup } = useGroup();
  const active = state?.active;
  if (!state || !active) return null;

  const goalsDone = active.goals.filter((goal) => goal.status === "done").length;
  const tasksDone = active.tasks.filter((task) => task.status === "done").length;
  const meeting = nextMeeting(active.meetings);
  const soon = meeting ? hoursUntil(meeting.startsAt) : null;

  return (
    <div className="space-y-4">
      <article className="card overflow-hidden">
        <Tree progress={active.progress} />
        <div className="space-y-3 px-4 pt-2 pb-4">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="font-display text-5xl text-pine tabular-nums">{active.progress}%</p>
              <p className="text-sm text-muted">{stageLabel(active.progress)}</p>
            </div>
            <p className="max-w-36 text-right text-xs text-muted">
              {active.role === "curator" ? "Вы ведёте круг" : "Вы в круге"}
            </p>
          </div>
          <p className="text-sm text-ink">Общий ход целей и парных заданий. Двигайте прогресс — ёлка одевается.</p>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-2xl bg-cream px-2 py-3">
              <p className="font-display text-xl text-pine tabular-nums">
                {goalsDone}/{active.goals.length}
              </p>
              <p className="text-xs text-muted">цели</p>
            </div>
            <div className="rounded-2xl bg-cream px-2 py-3">
              <p className="font-display text-xl text-pine tabular-nums">
                {tasksDone}/{active.tasks.length}
              </p>
              <p className="text-xs text-muted">задания</p>
            </div>
            <div className="rounded-2xl bg-cream px-2 py-3">
              <p className="font-display text-xl text-pine tabular-nums">{active.members.length}</p>
              <p className="text-xs text-muted">в круге</p>
            </div>
          </div>
        </div>
      </article>

      {state.groups.length > 1 ? (
        <label className="block space-y-1.5">
          <span className="text-sm font-medium">Группа</span>
          <select
            className={fieldClass}
            value={active.id}
            disabled={pending}
            onChange={(event) => void switchGroup(event.target.value)}
          >
            {state.groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      <Link to="/meetings" className="card block p-4 transition-transform duration-150 active:scale-[0.96]">
        <p className="text-xs font-semibold tracking-widest text-gold-deep uppercase">Ближайшая встреча</p>
        {meeting ? (
          <>
            <p className="mt-1 font-display text-2xl text-pine">{meeting.title}</p>
            <p className="text-sm text-ink">{formatWhen(meeting.startsAt)}</p>
            {meeting.placeName ? <p className="text-sm text-muted">{meeting.placeName}</p> : null}
            {soon != null && soon <= 36 && soon > -1 ? (
              <p className="mt-2 inline-flex rounded-full bg-gold px-3 py-1 text-xs font-semibold text-pine-deep">скоро</p>
            ) : null}
          </>
        ) : (
          <p className="mt-1 text-sm text-muted">
            {active.role === "curator" ? "Пока не назначена. Поставьте время во встречах." : "Куратор ещё не назначил встречу."}
          </p>
        )}
      </Link>

      {active.chatUrl ? (
        <button
          type="button"
          className="card flex min-h-14 w-full items-center justify-between px-4 text-left transition-transform active:scale-[0.96]"
          onClick={() => openExternal(active.chatUrl!)}
        >
          <span>
            <span className="block font-medium text-pine">Чат группы</span>
            <span className="text-sm text-muted">Основной разговор — там</span>
          </span>
          <span className="text-sm font-semibold text-gold-deep">Открыть</span>
        </button>
      ) : active.role === "curator" ? (
        <Link to="/lead" className="card block p-4 text-sm text-muted">
          Прикрепите ссылку на Telegram-чат в кабинете, чтобы круг знал, где говорить.
        </Link>
      ) : null}

      {active.role === "curator" ? (
        <section className="card space-y-3 p-4">
          <p className="text-xs font-semibold tracking-widest text-gold-deep uppercase">Приглашение</p>
          <p className="font-display text-3xl tracking-widest text-pine">{active.inviteCode}</p>
          <div className="flex flex-wrap gap-2">
            <CopyButton value={active.inviteCode} label="Код" />
            <CopyButton value={inviteLink(active.inviteCode)} label="Ссылка" />
          </div>
        </section>
      ) : null}

      <section className="card space-y-2 p-4">
        <p className="text-sm text-muted">Ваш ID для куратора</p>
        <p className="font-display text-2xl tracking-widest text-pine">{state.me.friendCode}</p>
        <CopyButton value={state.me.friendCode} label="Скопировать ID" />
        <div className="account-slot pt-2">
          <UserButton />
        </div>
        {active.role === "member" ? (
          <button
            type="button"
            className="min-h-11 text-sm font-semibold text-gold-deep"
            disabled={pending}
            onClick={() => void leaveGroup(active.id)}
          >
            Выйти из группы
          </button>
        ) : null}
      </section>
    </div>
  );
}
