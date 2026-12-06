import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { BadgeShelf } from "@/components/shelf";
import { Btn, CopyButton, fieldClass, Field } from "@/components/ui";
import { useGroup } from "@/components/group-context";
import { shortTitle } from "@/lib/mm/directions";
import { inviteLink } from "@/lib/mm/format";
import { openExternal } from "@/lib/mm/telegram";

export const Route = createFileRoute("/_app/circle")({ component: CirclePage });

function CirclePage() {
  const { state, pending, setHelpNeed } = useGroup();
  const active = state?.active;
  const [openId, setOpenId] = useState<string | null>(null);
  const [help, setHelp] = useState(state?.me.helpNeed ?? "");
  if (!state || !active) return null;
  const alone = active.members.length <= 1;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-3xl text-pine">Круг</h1>
        <p className="mt-1 text-sm text-muted">Люди, с которыми вы держите слово на этой неделе.</p>
      </div>
      {alone ? (
        <section className="card space-y-3 p-4">
          <h2 className="font-display text-2xl text-pine">В круге пока только вы</h2>
          <p className="text-sm text-muted">
            {active.role === "curator"
              ? "Отправьте приглашение. Без людей мастермайнд не начинается."
              : "Когда куратор позовёт ещё кого-то, карточки появятся здесь."}
          </p>
          {active.role === "curator" ? <Invite code={active.inviteCode} /> : null}
        </section>
      ) : active.role === "curator" ? (
        <Invite code={active.inviteCode} />
      ) : null}
      <ul className="space-y-3">
        {active.members.map((member) => {
          const person = active.people.find((item) => item.userId === member.userId);
          const open = openId === member.userId;
          const dirs = active.directions.filter((item) => item.userId === member.userId);
          const goals = active.goals.filter((item) => item.ownerId === member.userId);
          const self = member.userId === state.me.userId;
          return (
            <li key={member.userId} className="card p-4">
              <button type="button" className="flex min-h-11 w-full items-center gap-3 text-left" onClick={() => setOpenId(open ? null : member.userId)}>
                <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-full bg-pine-soft font-semibold text-pine">
                  {person?.photoUrl ? <img src={person.photoUrl} alt="" className="size-full object-cover" /> : member.displayName.slice(0, 1).toUpperCase()}
                </span>
                <span className="min-w-0">
                  <span className="block font-display text-xl text-pine">{member.displayName}</span>
                  <span className="text-xs text-muted">{member.role === "curator" ? "куратор" : "участник"}</span>
                </span>
              </button>
              {open ? (
                <div className="mt-3 space-y-3">
                  <p className="text-sm text-ink">{person?.helpNeed || (self ? "Напишите, с чем нужна помощь." : "Пока не написал, с чем помочь.")}</p>
                  {self ? (
                    <form
                      className="space-y-2"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void setHelpNeed(help);
                      }}
                    >
                      <Field label="С чем мне сейчас нужна помощь">
                        <input value={help} onChange={(event) => setHelp(event.target.value)} className={fieldClass} maxLength={180} />
                      </Field>
                      <Btn type="submit" disabled={pending}>
                        Сохранить
                      </Btn>
                    </form>
                  ) : null}
                  <p className="text-sm text-muted">
                    Обязательств закрыто {person?.commitmentsDone ?? 0} · встреч {person?.meetingsAttended ?? 0} · горячий стул {person?.hotSeats ?? 0}
                  </p>
                  {dirs.length ? (
                    <p className="text-sm text-ink">{dirs.map((item) => shortTitle(item.kind, item.label)).join(" · ")}</p>
                  ) : (
                    <p className="text-sm text-muted">Направления ещё не выбраны.</p>
                  )}
                  {goals.length ? (
                    <ul className="space-y-1">
                      {goals.slice(0, 4).map((goal) => (
                        <li key={goal.id} className="text-sm text-ink">
                          {goal.title} · {goal.progress}%
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted">Целей пока нет.</p>
                  )}
                  {self ? <BadgeShelf badges={active.badges} /> : null}
                  {active.seatNotes.some((note) => note.userId === member.userId) ? (
                    <ul className="space-y-1">
                      {active.seatNotes
                        .filter((note) => note.userId === member.userId)
                        .slice(-4)
                        .map((note) => (
                          <li key={note.id} className="text-sm text-muted">
                            {note.authorName}: {note.body}
                          </li>
                        ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Invite({ code }: { code: string }) {
  const link = inviteLink(code);
  return (
    <section className="card space-y-3 p-4">
      <p className="font-display text-2xl tracking-widest text-pine">{code}</p>
      <div className="flex flex-wrap gap-2">
        <Btn
          onClick={() =>
            openExternal(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent("Приглашение в мастермайнд")}`)
          }
        >
          Пригласить участника
        </Btn>
        <CopyButton value={link} label="Ссылка" />
      </div>
    </section>
  );
}
