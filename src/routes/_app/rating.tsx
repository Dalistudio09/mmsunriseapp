import { createFileRoute } from "@tanstack/react-router";
import { useGroup } from "@/components/group-context";

export const Route = createFileRoute("/_app/rating")({ component: RatingPage });

const KIND: Record<string, string> = {
  excused_skip: "Пропуск по уважительной причине",
  unexcused_skip: "Пропуск без уважительной причины",
  late: "Опоздание",
  missed_hot_seat: "Пропуск горячего стула",
  sabotage: "Саботаж парного задания",
  plan_score: "Выполнение плана",
  timely: "Своевременный план и отчёт",
  task_solo: "Одиночное задание",
  task_pair: "Парное задание",
};

function tenge(amount: number) {
  return `${new Intl.NumberFormat("ru-RU").format(amount)} ₸`;
}

function RatingPage() {
  const { state } = useGroup();
  const active = state?.active;
  if (!state || !active) return null;
  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-3xl text-pine">Рейтинг</h1>
        <p className="mt-1 text-sm text-muted">Баллы после последнего подтверждённого исключения. Штрафы в тенге.</p>
      </div>
      <section className="card p-4">
        <p className="text-sm text-muted">Фонд подарков</p>
        <p className="font-display text-3xl text-pine tabular-nums">{tenge(active.giftFund)}</p>
      </section>
      <ol className="space-y-2">
        {active.rating.map((row) => (
          <li key={row.userId} className="card flex items-center justify-between gap-3 px-4 py-3">
            <p className="text-sm text-ink">
              <span className="tabular-nums text-muted">{row.rank}. </span>
              {row.displayName}
              {row.excluded ? <span className="text-muted"> · исключён</span> : null}
            </p>
            <p className="font-display text-xl text-pine tabular-nums">{row.points}</p>
          </li>
        ))}
      </ol>
      {active.fines.length ? (
        <section className="card space-y-2 p-4">
          <h2 className="font-display text-xl text-pine">Штрафы</h2>
          <ul className="space-y-2">
            {active.fines.map((fine) => (
              <li key={fine.id} className="flex items-center justify-between gap-3 text-sm">
                <span>
                  {fine.displayName}
                  <span className="text-muted"> · {KIND[fine.kind] || fine.kind}</span>
                </span>
                <span className="tabular-nums">
                  {tenge(fine.amountKzt)} · {fine.status === "paid" ? "оплачен" : "не оплачен"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
