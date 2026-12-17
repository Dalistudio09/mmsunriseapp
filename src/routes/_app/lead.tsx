import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { getMemberLog, testBot } from "@/lib/mm/api";
import { Moderation } from "@/components/moderation";
import { formatWhen, memberPace } from "@/lib/mm/format";
import { useGroup } from "@/components/group-context";
import { Btn, CopyButton, fieldClass, Field } from "@/components/ui";
import { inviteLink } from "@/lib/mm/format";

export const Route = createFileRoute("/_app/lead")({ component: LeadPage });

function LeadPage() {
  const group = useGroup();
  const { state, pending } = group;
  const active = state?.active;
  const [friend, setFriend] = useState("");
  const [chatUrl, setChatUrl] = useState("");
  const [chatId, setChatId] = useState("");
  const [token, setToken] = useState("");
  const [botNote, setBotNote] = useState<string | null>(null);
  const [confirm, setConfirm] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    if (!active) return;
    setChatUrl(active.chatUrl ?? "");
    setChatId(active.telegramChatId ?? "");
  }, [active]);

  if (!state || !active) return null;
  if (active.role !== "curator") {
    return (
      <div className="card p-4">
        <h1 className="font-display text-2xl text-pine">Кабинет куратора</h1>
        <p className="mt-2 text-sm text-muted">Этот раздел видит только тот, кто создал группу.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-3xl text-pine">Кабинет</h1>
        <p className="mt-1 text-sm text-muted">
          {active.curatorKind === "offline"
            ? "Офлайн-куратор: воскресные встречи."
            : active.curatorKind === "online"
              ? "Онлайн-куратор: горячий стул и задания."
              : "Доступ, чат и ход каждого участника."}
        </p>
      </div>
      <Moderation />

      <section className="card space-y-3 p-4">
        <h2 className="font-display text-xl text-pine">Приглашение</h2>
        <p className="font-display text-3xl tracking-widest text-pine">{active.inviteCode}</p>
        <div className="flex flex-wrap gap-2">
          <CopyButton value={active.inviteCode} label="Код" />
          <CopyButton value={inviteLink(active.inviteCode)} label="Ссылка" />
        </div>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void group.addByFriendCode(active.id, friend).then((res) => {
              if (res.ok) setFriend("");
            });
          }}
        >
          <Field label="Добавить по ID участника">
            <input value={friend} onChange={(event) => setFriend(event.target.value.toUpperCase())} className={`${fieldClass} tracking-widest uppercase`} maxLength={10} placeholder="ID из его профиля" />
          </Field>
          <Btn type="submit" tone="ghost" disabled={pending || friend.trim().length < 6}>
            Добавить
          </Btn>
        </form>
      </section>

      <section className="card space-y-3 p-4">
        <h2 className="font-display text-xl text-pine">Telegram</h2>
        <p className="text-sm text-muted">
          Ссылка на чат — чтобы люди открывали разговор. Токен бота и ID чата — чтобы новые задания и встречи сами писали в группу.
        </p>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void group.setIntegrations({
              groupId: active.id,
              chatUrl,
              telegramChatId: chatId,
              botToken: token || undefined,
            }).then((res) => {
              if (res.ok) setToken("");
            });
          }}
        >
          <Field label="Ссылка на чат">
            <input value={chatUrl} onChange={(event) => setChatUrl(event.target.value)} className={fieldClass} placeholder="https://t.me/… или @name" />
          </Field>
          <Field label="ID чата">
            <input value={chatId} onChange={(event) => setChatId(event.target.value)} className={fieldClass} placeholder="-100…" />
          </Field>
          <Field label={active.botOn ? "Новый токен бота, если меняете" : "Токен бота"}>
            <input value={token} onChange={(event) => setToken(event.target.value)} className={fieldClass} placeholder="123456:ABC…" autoComplete="off" />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Btn type="submit" disabled={pending}>
              Сохранить
            </Btn>
            <Btn
              type="button"
              tone="ghost"
              disabled={pending}
              onClick={() => {
                setBotNote(null);
                void testBot({ data: { groupId: active.id } }).then((res) => {
                  setBotNote(res.ok ? `Бот @${res.username} на связи` : res.error);
                });
              }}
            >
              Проверить бота
            </Btn>
            {active.botOn ? (
              <Btn
                type="button"
                tone="ghost"
                disabled={pending}
                onClick={() =>
                  void group.setIntegrations({
                    groupId: active.id,
                    chatUrl,
                    telegramChatId: chatId,
                    clearBot: true,
                  })
                }
              >
                Отключить бота
              </Btn>
            ) : null}
          </div>
          {botNote ? <p className="text-sm text-pine">{botNote}</p> : null}
          <p className="text-xs text-muted">
            Бот создаётся у @BotFather, его добавляют в группу. ID чата обычно начинается с -100. Пока бот не подключён, напоминания живут в колокольчике.
          </p>
        </form>
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-2xl text-pine">Участники</h2>
        <ul className="space-y-3">
          {active.members.map((member) => {
            const pace = memberPace(active.goals, active.tasks, member.userId);
            const open = openId === member.userId;
            return (
              <li key={member.userId} className="card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-xl text-pine">{member.displayName}</h3>
                    <p className="text-sm text-muted">{member.role === "curator" ? "куратор" : "участник"}</p>
                  </div>
                  <p className="font-display text-2xl text-pine tabular-nums">{pace.avg}%</p>
                </div>
                <p className="mt-1 text-sm text-muted">
                  цели {pace.goalsDone}/{pace.goalsTotal} · задания {pace.tasksDone}/{pace.tasksTotal}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Btn tone="ghost" onClick={() => setOpenId(open ? null : member.userId)}>
                    {open ? "Скрыть ход" : "Ход"}
                  </Btn>
                  {member.userId !== state.me.userId ? (
                    <button
                      type="button"
                      className="min-h-11 px-2 text-sm text-muted"
                      disabled={pending}
                      onClick={() => void group.removeMember(active.id, member.userId)}
                    >
                      Убрать доступ
                    </button>
                  ) : null}
                </div>
                {open ? <MemberLog groupId={active.id} memberId={member.userId} /> : null}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="card space-y-3 p-4">
        <h2 className="font-display text-xl text-pine">Удалить группу</h2>
        <p className="text-sm text-muted">Введите имя «{active.name}», чтобы стереть круг вместе с целями.</p>
        <input value={confirm} onChange={(event) => setConfirm(event.target.value)} className={fieldClass} />
        <Btn
          tone="ghost"
          disabled={pending || confirm !== active.name}
          onClick={() => void group.deleteGroup(active.id, confirm)}
        >
          Удалить навсегда
        </Btn>
      </section>
    </div>
  );
}

function MemberLog({ groupId, memberId }: { groupId: string; memberId: string }) {
  const [lines, setLines] = useState<{ at: string; summary: string }[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let dead = false;
    void getMemberLog({ data: { groupId, memberId } }).then((res) => {
      if (dead) return;
      if (res.ok) setLines(res.events);
      else setError(res.error);
    });
    return () => {
      dead = true;
    };
  }, [groupId, memberId]);
  if (error) return <p className="mt-3 text-sm text-muted">{error}</p>;
  if (!lines) return <p className="mt-3 text-sm text-muted">Смотрим ход…</p>;
  if (!lines.length) return <p className="mt-3 text-sm text-muted">Пока без отметок.</p>;
  return (
    <ul className="mt-3 space-y-2">
      {lines.map((line, index) => (
        <li key={`${line.at}-${index}`} className="rounded-2xl bg-cream px-3 py-2">
          <p className="text-sm text-ink">{line.summary}</p>
          <p className="text-xs text-muted">{line.at ? formatWhen(line.at) : ""}</p>
        </li>
      ))}
    </ul>
  );
}
