import { useEffect, useState } from "react";
import { useGroup } from "@/components/group-context";
import { BreathSession } from "@/components/breath";
import { Btn, fieldClass } from "@/components/ui";
import { MEDITATIONS } from "@/lib/mm/meditations";
import { formatWhen, twoGisUrl } from "@/lib/mm/format";
import { openExternal, telegramMain } from "@/lib/mm/telegram";

const STEPS = ["Разогрев", "Отчёты", "Горячий стул", "План"] as const;
const WARMUP = MEDITATIONS.find((item) => item.id === "call") ?? MEDITATIONS[0]!;

export function MeetingRoom({ meetingId, onClose }: { meetingId: number; onClose: () => void }) {
  const group = useGroup();
  const active = group.state?.active;
  const meeting = active?.meetings.find((item) => item.id === meetingId);
  const [step, setStep] = useState(0);
  const [seat, setSeat] = useState(0);
  const [left, setLeft] = useState(0);
  const [running, setRunning] = useState(false);
  const [note, setNote] = useState("");
  const [promise, setPromise] = useState("");
  const [breath, setBreath] = useState(false);
  const [whyFor, setWhyFor] = useState<number | null>(null);
  const [why, setWhy] = useState("");
  const me = group.state?.me.userId ?? "";

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setLeft((value) => (value > 0 ? value - 1 : 0)), 1000);
    return () => window.clearInterval(timer);
  }, [running]);

  useEffect(() => {
    return telegramMain(step < 3 ? "Дальше" : "Закрыть", () => {
      if (step < 3) setStep((value) => value + 1);
      else onClose();
    });
  }, [step, onClose]);

  if (!active || !group.state) return null;
  if (!meeting) {
    return (
      <div className="fixed inset-0 z-50 grid place-items-center bg-cream px-4">
        <div className="card space-y-3 p-4">
          <p className="text-sm text-ink">Этой встречи уже нет в календаре.</p>
          <Btn onClick={onClose}>Закрыть</Btn>
        </div>
      </div>
    );
  }

  const seats = meeting.hotSeats.map((id) => active.members.find((member) => member.userId === id)).filter((member) => member != null);
  const current = seats[seat];
  const present = new Set(active.presence.filter((row) => row.meetingId === meeting.id).map((row) => row.userId));
  const report = active.commitments.filter((item) => item.weekKey === active.weekKey);
  const notes = active.seatNotes.filter((item) => item.meetingId === meeting.id);
  const nextMine = active.commitments.filter((item) => item.userId === me && item.weekKey > active.weekKey);
  const place = meeting.placeId ? active.places.find((item) => item.id === meeting.placeId) : null;
  const minutes = Math.floor(left / 60);
  const seconds = String(left % 60).padStart(2, "0");

  function toggleSeat(userId: string) {
    const has = meeting!.hotSeats.includes(userId);
    const userIds = has ? meeting!.hotSeats.filter((id) => id !== userId) : [...meeting!.hotSeats, userId].slice(0, 2);
    void group.setHotSeats({ groupId: active!.id, meetingId: meeting!.id, userIds, seatMinutes: meeting!.seatMinutes });
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-cream">
      <div className="mx-auto min-h-dvh max-w-xl space-y-4 px-4 py-4 pb-28">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold tracking-widest text-gold-deep uppercase">Встреча</p>
            <h1 className="font-display text-3xl text-pine">{meeting.title}</h1>
            <p className="text-sm text-muted">{formatWhen(meeting.startsAt)}</p>
          </div>
          <Btn tone="ghost" onClick={onClose}>
            Закрыть
          </Btn>
        </div>
        <ol className="grid grid-cols-2 gap-2">
          {STEPS.map((label, index) => (
            <li key={label}>
              <button
                type="button"
                className={`min-h-11 w-full rounded-2xl px-2 text-sm font-semibold ${step === index ? "bg-pine text-cream" : "bg-paper text-muted"}`}
                onClick={() => setStep(index)}
              >
                {index + 1}. {label}
              </button>
            </li>
          ))}
        </ol>

        {step === 0 ? (
          <section className="card space-y-3 p-4">
            <h2 className="font-display text-xl text-pine">Кто пришёл</h2>
            <ul className="space-y-2">
              {active.members.map((member) => (
                <li key={member.userId} className="flex items-center justify-between gap-3">
                  <span className="text-sm text-ink">{member.displayName}</span>
                  <Btn
                    tone={present.has(member.userId) ? "pine" : "ghost"}
                    disabled={group.pending || (active.role !== "curator" && member.userId !== me)}
                    onClick={() => void group.setPresence(active.id, meeting.id, member.userId, !present.has(member.userId))}
                  >
                    {present.has(member.userId) ? "Здесь" : "Нет"}
                  </Btn>
                </li>
              ))}
            </ul>
            <p className="text-sm text-muted">Если кругу нужно собраться — две минуты «Перед встречей».</p>
            <Btn tone="gold" onClick={() => setBreath(true)}>
              Разогрев, 2 минуты
            </Btn>
            {place && meeting.format !== "online" ? (
              <Btn tone="ghost" onClick={() => openExternal(twoGisUrl(place))}>
                Место в 2ГИС
              </Btn>
            ) : null}
          </section>
        ) : null}

        {step === 1 ? (
          <section className="space-y-3">
            <h2 className="font-display text-xl text-pine">Отчёты</h2>
            <p className="text-sm text-muted">Обязательства этой недели: сделал, не вышло и почему.</p>
            {active.members.map((member) => {
              const items = report.filter((item) => item.userId === member.userId);
              const mine = member.userId === me;
              return (
                <article key={member.userId} className="card space-y-2 p-4">
                  <h3 className="font-display text-lg text-pine">{member.displayName}</h3>
                  {items.length === 0 ? <p className="text-sm text-muted">На эту неделю ничего не брал.</p> : null}
                  <ul className="space-y-2">
                    {items.map((item) => (
                      <li key={item.id} className="text-sm text-ink">
                        <p>
                          {item.body}
                          <span className="text-muted">
                            {" "}
                            · {item.status === "done" ? "сделано" : item.status === "missed" ? `не вышло${item.why ? `: ${item.why}` : ""}` : "в работе"}
                          </span>
                        </p>
                        {mine && item.status === "open" ? (
                          <div className="mt-2 flex flex-wrap gap-2">
                            <Btn disabled={group.pending} onClick={() => void group.setCommitment(active.id, item.id, "done")}>
                              Сделал
                            </Btn>
                            <Btn tone="ghost" disabled={group.pending} onClick={() => setWhyFor(item.id)}>
                              Не получилось
                            </Btn>
                          </div>
                        ) : null}
                        {whyFor === item.id ? (
                          <form
                            className="mt-2 flex gap-2"
                            onSubmit={(event) => {
                              event.preventDefault();
                              void group.setCommitment(active.id, item.id, "missed", why).then((res) => {
                                if (res.ok) {
                                  setWhyFor(null);
                                  setWhy("");
                                }
                              });
                            }}
                          >
                            <input value={why} onChange={(event) => setWhy(event.target.value)} className={fieldClass} placeholder="Коротко, почему" maxLength={180} required />
                            <Btn type="submit" disabled={group.pending}>
                              Ок
                            </Btn>
                          </form>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </article>
              );
            })}
          </section>
        ) : null}

        {step === 2 ? (
          <section className="card space-y-3 p-4">
            <h2 className="font-display text-xl text-pine">Горячий стул</h2>
            {active.role === "curator" ? (
              <div className="flex flex-wrap gap-2">
                {active.members.map((member) => (
                  <Btn key={member.userId} tone={meeting.hotSeats.includes(member.userId) ? "pine" : "ghost"} disabled={group.pending} onClick={() => toggleSeat(member.userId)}>
                    {member.displayName.split(" ")[0]}
                  </Btn>
                ))}
              </div>
            ) : null}
            {seats.length === 0 ? <p className="text-sm text-muted">Куратор ещё не отметил, кто сегодня говорит. Можно одного или двоих.</p> : null}
            {current ? (
              <>
                <p className="font-display text-2xl text-pine">{current.displayName}</p>
                <p className="font-display text-4xl text-pine tabular-nums">
                  {minutes}:{seconds}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Btn
                    onClick={() => {
                      setLeft(meeting.seatMinutes * 60);
                      setRunning(true);
                    }}
                  >
                    Старт {meeting.seatMinutes} мин
                  </Btn>
                  <Btn tone="ghost" onClick={() => setRunning(false)}>
                    Пауза
                  </Btn>
                  {seat < seats.length - 1 ? (
                    <Btn
                      tone="ghost"
                      onClick={() => {
                        setSeat((value) => value + 1);
                        setRunning(false);
                        setLeft(0);
                      }}
                    >
                      Следующий
                    </Btn>
                  ) : null}
                </div>
                <textarea
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  className={`${fieldClass} min-h-24`}
                  placeholder="Совет или заметка для этого человека"
                  maxLength={400}
                />
                <Btn
                  disabled={group.pending || note.trim().length < 2}
                  onClick={() =>
                    void group.addSeatNote({ groupId: active.id, meetingId: meeting.id, userId: current.userId, body: note }).then((res) => {
                      if (res.ok) setNote("");
                    })
                  }
                >
                  Сохранить в профиль
                </Btn>
              </>
            ) : null}
            {notes.length ? (
              <ul className="space-y-2">
                {notes.map((item) => (
                  <li key={item.id} className="rounded-2xl bg-cream px-3 py-2 text-sm text-ink">
                    {item.body}
                    <span className="text-muted"> · {item.authorName}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        ) : null}

        {step === 3 ? (
          <section className="card space-y-3 p-4">
            <h2 className="font-display text-xl text-pine">План на следующую неделю</h2>
            <p className="text-sm text-muted">От одного до трёх пунктов. Они появятся в плане после смены недели.</p>
            <textarea value={promise} onChange={(event) => setPromise(event.target.value)} className={`${fieldClass} min-h-20`} maxLength={180} />
            <Btn
              disabled={group.pending || promise.trim().length < 2 || nextMine.length >= 3}
              onClick={() =>
                void group.createCommitment({ groupId: active.id, body: promise, week: "next" }).then((res) => {
                  if (res.ok) setPromise("");
                })
              }
            >
              Беру
            </Btn>
            <ul className="space-y-2">
              {nextMine.map((item) => (
                <li key={item.id} className="text-sm text-ink">
                  {item.body}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
      {breath ? (
        <BreathSession
          item={WARMUP}
          onClose={() => setBreath(false)}
          onDone={() => {
            void group.logBreath(WARMUP.id);
          }}
        />
      ) : null}
    </div>
  );
}