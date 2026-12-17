import { useState } from "react";
import { setCuratorTrack } from "@/lib/mm/moderation";
import { UserButton } from "@/lib/auth/gates";
import { CopyButton, Btn, fieldClass, Field } from "./ui";
import { useGroup } from "./group-context";

export function EmptyGate() {
  const { state } = useGroup();
  if (!state) return null;
  if (state.me.platformRole === "owner") return <OwnerDesk />;
  if (state.me.platformRole === "curator") return <CuratorStart />;
  return <WaitScreen />;
}

export function BlockedScreen() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-4 px-4 py-10">
      <div>
        <p className="text-xs font-semibold tracking-widest text-gold-deep uppercase">Mastermind</p>
        <h1 className="font-display text-3xl text-pine">Доступ ограничен</h1>
        <p className="mt-2 text-sm text-muted">Главный администратор закрыл вход. Когда доступ вернут, группа снова откроется.</p>
      </div>
      <section className="card p-4">
        <div className="account-slot">
          <UserButton />
        </div>
      </section>
    </main>
  );
}

function WaitScreen() {
  const { state } = useGroup();
  if (!state) return null;
  return (
    <div className="space-y-4">
      <div className="px-1">
        <p className="text-xs font-semibold tracking-widest text-gold-deep uppercase">Mastermind</p>
        <h1 className="font-display text-3xl text-pine">Ожидайте приглашения</h1>
        <p className="mt-2 text-sm text-muted">
          Без приглашения куратора здесь ничего не открывается. Передайте ему свой ID — он добавит вас в группу.
        </p>
      </div>
      <section className="card space-y-3 p-4">
        <p className="text-sm text-muted">Ваш ID</p>
        <p className="font-display text-3xl tracking-widest text-pine">{state.me.friendCode}</p>
        <CopyButton value={state.me.friendCode} label="Скопировать ID" />
      </section>
      <section className="card p-4">
        <div className="account-slot">
          <UserButton />
        </div>
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-2xl bg-cream px-2 py-3">
      <p className="font-display text-xl text-pine tabular-nums">{value}</p>
      <p className="text-xs text-muted">{label}</p>
    </div>
  );
}

function CuratorStart() {
  const { pending, createGroup, state } = useGroup();
  const [name, setName] = useState("");
  if (!state) return null;
  return (
    <div className="space-y-4">
      <div className="px-1">
        <h1 className="font-display text-3xl text-pine">Ваша группа</h1>
        <p className="mt-2 text-sm text-muted">Доступ куратора открыт. Создайте группу и пригласите участников — сами они войти не могут.</p>
      </div>
      <form
        className="card space-y-3 p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void createGroup(name);
        }}
      >
        <Field label="Название группы">
          <input value={name} onChange={(event) => setName(event.target.value)} className={fieldClass} maxLength={48} placeholder="Рассвет по четвергам" />
        </Field>
        <Btn type="submit" disabled={pending || name.trim().length < 2} className="w-full">
          Создать группу
        </Btn>
      </form>
      <section className="card p-4">
        <div className="account-slot">
          <UserButton />
        </div>
      </section>
    </div>
  );
}

export function OwnerDesk() {
  const { state, pending, createGroup, setCuratorAccess, setPersonBlocked, ownerRemoveMember, ownerDeleteGroup, refresh } = useGroup();
  const [name, setName] = useState("");
  const [dropGroup, setDropGroup] = useState<string | null>(null);
  if (!state) return null;
  const people = state.directory ?? [];
  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-semibold tracking-widest text-gold-deep uppercase">Владелец</p>
        <h1 className="font-display text-3xl text-pine">Доступ</h1>
        <p className="mt-1 text-sm text-muted">Только вы назначаете кураторов. Куратор создаёт свою группу и зовёт участников. Сами вы тоже можете открыть круг.</p>
      </div>
      {state.stats ? (
        <section className="card grid grid-cols-2 gap-2 p-4 text-center">
          <Stat label="группы" value={state.stats.groups} />
          <Stat label="люди" value={state.stats.members} />
          <Stat label="обязательства" value={`${state.stats.commitmentsDone}/${state.stats.commitmentsTotal}`} />
          <Stat label="явки" value={state.stats.attendance} />
        </section>
      ) : null}
      <form
        className="card space-y-3 p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void createGroup(name);
        }}
      >
        <Field label="Своя группа">
          <input value={name} onChange={(event) => setName(event.target.value)} className={fieldClass} maxLength={48} placeholder="Рассвет по четвергам" />
        </Field>
        <Btn type="submit" disabled={pending || name.trim().length < 2}>
          Создать группу
        </Btn>
      </form>
      <ul className="space-y-3">
        {people.map((person) => {
          const self = person.userId === state.me.userId;
          const roleLabel =
            person.platformRole === "owner" ? "главный администратор" : person.platformRole === "curator" ? "куратор" : "без доступа";
          return (
            <li key={person.userId} className="card space-y-3 p-4">
              <div>
                <h2 className="font-display text-xl text-pine">{person.displayName}</h2>
                <p className="text-sm text-muted">
                  {roleLabel}
                  {person.blocked ? " · доступ закрыт" : ""}
                  {self ? " · это вы" : ""}
                </p>
                <p className="mt-1 text-xs tracking-widest text-muted">{person.friendCode}</p>
              </div>
              {person.groups.length ? (
                <ul className="space-y-2">
                  {person.groups.map((group) => (
                    <li key={group.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-cream px-3 py-2">
                      <p className="text-sm text-ink">
                        {group.name}
                        <span className="text-muted"> · {group.leads ? "ведёт" : "участник"}</span>
                      </p>
                      {self ? null : (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            className="min-h-11 px-2 text-sm text-muted"
                            disabled={pending}
                            onClick={() => void ownerRemoveMember(group.id, person.userId)}
                          >
                            Убрать
                          </button>
                          {group.leads ? (
                            <button
                              type="button"
                              className="min-h-11 px-2 text-sm text-gold-deep"
                              disabled={pending}
                              onClick={() => {
                                if (dropGroup !== group.id) {
                                  setDropGroup(group.id);
                                  return;
                                }
                                setDropGroup(null);
                                void ownerDeleteGroup(group.id);
                              }}
                            >
                              {dropGroup === group.id ? "Удалить группу" : "Группа"}
                            </button>
                          ) : null}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">Не в группе.</p>
              )}
              {self || person.platformRole === "owner" ? null : (
                <div className="flex flex-wrap gap-2">
                  {person.groups.map((group) => (
                    <div key={`${person.userId}-${group.id}`} className="flex flex-wrap gap-2">
                      <Btn tone="ghost" disabled={pending} onClick={() => void setCuratorTrack({ data: { groupId: group.id, userId: person.userId, kind: "offline" } }).then(() => refresh())}>
                        Офлайн
                      </Btn>
                      <Btn tone="ghost" disabled={pending} onClick={() => void setCuratorTrack({ data: { groupId: group.id, userId: person.userId, kind: "online" } }).then(() => refresh())}>
                        Онлайн
                      </Btn>
                      <Btn tone="ghost" disabled={pending} onClick={() => void setCuratorTrack({ data: { groupId: group.id, userId: person.userId, kind: "both" } }).then(() => refresh())}>
                        Оба
                      </Btn>
                    </div>
                  ))}
                  {person.platformRole === "curator" ? (
                    <Btn tone="ghost" disabled={pending} onClick={() => void setCuratorAccess(person.userId, false)}>
                      Забрать куратора
                    </Btn>
                  ) : (
                    <Btn disabled={pending} onClick={() => void setCuratorAccess(person.userId, true)}>
                      Сделать куратором
                    </Btn>
                  )}
                  {person.blocked ? (
                    <Btn tone="ghost" disabled={pending} onClick={() => void setPersonBlocked(person.userId, false)}>
                      Вернуть доступ
                    </Btn>
                  ) : (
                    <Btn tone="ghost" disabled={pending} onClick={() => void setPersonBlocked(person.userId, true)}>
                      Ограничить
                    </Btn>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
