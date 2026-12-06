import { useState } from "react";
import { useGroup } from "@/components/group-context";
import { Btn, CopyButton, fieldClass } from "@/components/ui";
import { DIRECTION_LABELS, type DirectionKind } from "@/lib/mm/directions";
import { inviteLink } from "@/lib/mm/format";

const KINDS = Object.keys(DIRECTION_LABELS) as Exclude<DirectionKind, "other">[];

export function Welcome() {
  const group = useGroup();
  const active = group.state?.active;
  const [step, setStep] = useState(0);
  const [picks, setPicks] = useState<Exclude<DirectionKind, "other">[]>([]);
  const [goal, setGoal] = useState("");
  if (!group.state || !active || active.onboarded) return null;
  const curator = active.role === "curator";
  const steps = curator ? ["Круг", "Встреча", "Люди"] : ["Цикл", "Направления", "Первая цель"];

  function toggle(kind: Exclude<DirectionKind, "other">) {
    setPicks((current) => {
      if (current.includes(kind)) return current.filter((item) => item !== kind);
      if (current.length >= 3) return current;
      return [...current, kind];
    });
  }

  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-cream">
      <div className="mx-auto flex min-h-dvh max-w-xl flex-col gap-4 px-4 py-8">
        <p className="text-xs font-semibold tracking-widest text-gold-deep uppercase">
          {step + 1} из {steps.length}
        </p>
        <div className="h-1.5 overflow-hidden rounded-full bg-line">
          <div className="h-full bg-pine" style={{ width: `${((step + 1) / steps.length) * 100}%` }} />
        </div>
        {curator ? (
          step === 0 ? (
            <section className="space-y-3">
              <h1 className="font-display text-4xl text-pine">Вы ведёте круг</h1>
              <p className="text-sm text-ink">Назначьте встречу, позовите 4–8 человек и держите неделю: обязательства, отчёт, горячий стул, новые обещания.</p>
            </section>
          ) : step === 1 ? (
            <section className="space-y-3">
              <h1 className="font-display text-4xl text-pine">Поставьте встречу</h1>
              <p className="text-sm text-ink">Раз в неделю, один день и время. Формат — офлайн, онлайн или смешанный. Это можно сделать во вкладке «Встречи».</p>
            </section>
          ) : (
            <section className="space-y-3">
              <h1 className="font-display text-4xl text-pine">Позовите людей</h1>
              <p className="font-display text-3xl tracking-widest text-pine">{active.inviteCode}</p>
              <CopyButton value={inviteLink(active.inviteCode)} label="Ссылка в Telegram" />
            </section>
          )
        ) : step === 0 ? (
          <section className="space-y-3">
            <h1 className="font-display text-4xl text-pine">Что такое мастермайнд</h1>
            <p className="text-sm text-ink">На неделю берёте 1–3 обязательства. В середине недели — напоминание. На встрече честно говорите, что вышло, один-два человека садятся на горячий стул, и круг берёт новые обещания.</p>
          </section>
        ) : step === 1 ? (
          <section className="space-y-3">
            <h1 className="font-display text-4xl text-pine">1–3 направления</h1>
            <div className="flex flex-wrap gap-2">
              {KINDS.map((kind) => (
                <button
                  key={kind}
                  type="button"
                  className={`min-h-11 rounded-full px-4 text-sm font-semibold ${picks.includes(kind) ? "bg-pine text-cream" : "bg-paper text-pine"}`}
                  onClick={() => toggle(kind)}
                >
                  {DIRECTION_LABELS[kind]}
                </button>
              ))}
            </div>
          </section>
        ) : (
          <section className="space-y-3">
            <h1 className="font-display text-4xl text-pine">Первая цель</h1>
            <p className="text-sm text-ink">Одна ясная формулировка. За неё на ёлке появится первая игрушка.</p>
            <input value={goal} onChange={(event) => setGoal(event.target.value)} className={fieldClass} maxLength={120} placeholder="Например: закрыть три встречи с клиентами" />
          </section>
        )}
        <div className="mt-auto flex gap-2">
          {step > 0 ? (
            <Btn tone="ghost" onClick={() => setStep((value) => value - 1)}>
              Назад
            </Btn>
          ) : null}
          <Btn
            className="flex-1"
            disabled={group.pending || (!curator && step === 1 && picks.length === 0) || (!curator && step === 2 && goal.trim().length < 2)}
            onClick={() => {
              if (step < 2) {
                if (!curator && step === 1) {
                  void group.setDirections({ groupId: active.id, picks: picks.map((kind) => ({ kind })) }).then((res) => {
                    if (res.ok) setStep(2);
                  });
                  return;
                }
                setStep((value) => value + 1);
                return;
              }
              if (!curator && goal.trim().length > 1) {
                const directionId = active.directions.find((item) => item.userId === group.state?.me.userId)?.id;
                void group
                  .createGoal({
                    groupId: active.id,
                    title: goal.trim(),
                    deadline: "",
                    scope: "personal",
                    directionId,
                  })
                  .then((res) => {
                    if (res.ok) void group.finishOnboarding();
                  });
                return;
              }
              void group.finishOnboarding();
            }}
          >
            {step < 2 ? "Дальше" : "В круг"}
          </Btn>
        </div>
      </div>
    </div>
  );
}
