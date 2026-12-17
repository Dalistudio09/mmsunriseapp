import { useState } from "react";
import { useGroup } from "@/components/group-context";
import { Btn, fieldClass, Field } from "@/components/ui";
import { bookHotSeat, decideExclusion, markMember, runDraw, setFinePaid, setPlanScore } from "@/lib/mm/moderation";

const MARKS = [
  ["excused_skip", "Пропуск по уважительной причине, −15"],
  ["unexcused_skip", "Пропуск без уведомления, −25 и 10 000 ₸"],
  ["late", "Опоздание больше 10 минут, −15 и 5 000 ₸"],
  ["missed_hot_seat", "Пропуск горячего стула, −25 и 5 000 ₸"],
  ["sabotage", "Саботаж парного задания, −40 и 10 000 ₸"],
] as const;

export function Moderation() {
  const { state, refresh } = useGroup();
  const active = state?.active;
  const [userId, setUserId] = useState("");
  const [kind, setKind] = useState<(typeof MARKS)[number][0]>("late");
  const [note, setNote] = useState("");
  const [scoreFor, setScoreFor] = useState("");
  const [points, setPoints] = useState("15");
  const [slotFor, setSlotFor] = useState("");
  const [when, setWhen] = useState("");
  if (!state || !active || active.role !== "curator") return null;

  const members = active.members.filter((member) => !member.excluded);

  return (
    <div className="space-y-4">
      <section className="card space-y-3 p-4">
        <h2 className="font-display text-xl text-pine">Отметки</h2>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void markMember({ data: { groupId: active.id, userId, kind, note } }).then(() => refresh());
          }}
        >
          <Field label="Участник">
            <select value={userId} onChange={(event) => setUserId(event.target.value)} className={fieldClass} required>
              <option value="">Выберите</option>
              {members.map((member) => (
                <option key={member.userId} value={member.userId}>
                  {member.displayName}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Что случилось">
            <select value={kind} onChange={(event) => setKind(event.target.value as typeof kind)} className={fieldClass}>
              {MARKS.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Заметка">
            <input value={note} onChange={(event) => setNote(event.target.value)} className={fieldClass} maxLength={200} />
          </Field>
          <Btn type="submit">Записать</Btn>
        </form>
      </section>

      <section className="card space-y-3 p-4">
        <h2 className="font-display text-xl text-pine">Выполнение плана</h2>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void setPlanScore({ data: { groupId: active.id, userId: scoreFor, points: Number(points) } }).then(() => refresh());
          }}
        >
          <Field label="Участник">
            <select value={scoreFor} onChange={(event) => setScoreFor(event.target.value)} className={fieldClass} required>
              <option value="">Выберите</option>
              {members.map((member) => (
                <option key={member.userId} value={member.userId}>
                  {member.displayName}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Баллы, от 10 до 20">
            <input value={points} onChange={(event) => setPoints(event.target.value)} inputMode="numeric" className={fieldClass} />
          </Field>
          <Btn type="submit">Поставить</Btn>
        </form>
      </section>

      {active.exclusions.filter((item) => item.status === "pending").length ? (
        <section className="card space-y-3 p-4">
          <h2 className="font-display text-xl text-pine">Исключение ждёт подтверждения</h2>
          <ul className="space-y-3">
            {active.exclusions
              .filter((item) => item.status === "pending")
              .map((item) => (
                <li key={item.id} className="space-y-2">
                  <p className="text-sm text-ink">
                    {item.displayName}
                    <span className="text-muted"> · {item.reason === "no_plan" ? "нет плана вторую неделю" : "второй пропуск без уважительной причины"}</span>
                  </p>
                  <div className="flex gap-2">
                    <Btn onClick={() => void decideExclusion({ data: { groupId: active.id, exclusionId: item.id, accept: true } }).then(() => refresh())}>
                      Подтвердить
                    </Btn>
                    <Btn tone="ghost" onClick={() => void decideExclusion({ data: { groupId: active.id, exclusionId: item.id, accept: false } }).then(() => refresh())}>
                      Отклонить
                    </Btn>
                  </div>
                </li>
              ))}
          </ul>
        </section>
      ) : null}

      {active.fines.some((fine) => fine.status === "unpaid") ? (
        <section className="card space-y-3 p-4">
          <h2 className="font-display text-xl text-pine">Неоплаченные штрафы</h2>
          <ul className="space-y-2">
            {active.fines
              .filter((fine) => fine.status === "unpaid")
              .map((fine) => (
                <li key={fine.id} className="flex items-center justify-between gap-3 text-sm">
                  <span>
                    {fine.displayName} · {new Intl.NumberFormat("ru-RU").format(fine.amountKzt)} ₸
                  </span>
                  <button type="button" className="min-h-11 text-sm font-semibold text-gold-deep" onClick={() => void setFinePaid({ data: { groupId: active.id, fineId: fine.id, paid: true } }).then(() => refresh())}>
                    Оплачен
                  </button>
                </li>
              ))}
          </ul>
        </section>
      ) : null}

      <section className="card space-y-3 p-4">
        <h2 className="font-display text-xl text-pine">Горячий стул</h2>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void bookHotSeat({ data: { groupId: active.id, userId: slotFor, startsAt: when } }).then(() => refresh());
          }}
        >
          <Field label="Участник">
            <select value={slotFor} onChange={(event) => setSlotFor(event.target.value)} className={fieldClass} required>
              <option value="">Выберите</option>
              {members.map((member) => (
                <option key={member.userId} value={member.userId}>
                  {member.displayName}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Вторник, среда или четверг">
            <input type="datetime-local" value={when} onChange={(event) => setWhen(event.target.value)} className={fieldClass} required />
          </Field>
          <Btn type="submit">Поставить слот</Btn>
        </form>
      </section>

      <section className="card space-y-3 p-4">
        <h2 className="font-display text-xl text-pine">Подарок среди трёх лучших</h2>
        <p className="text-sm text-muted">Случайный выбор среди трёх лучших по рейтингу. Фонд: {new Intl.NumberFormat("ru-RU").format(active.giftFund)} ₸.</p>
        <Btn onClick={() => void runDraw({ data: { groupId: active.id } }).then(() => refresh())}>Разыграть</Btn>
      </section>
    </div>
  );
}
