import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { MEDITATIONS, type Meditation } from "@/lib/mm/meditations";
import { BreathSession } from "@/components/breath";

export const Route = createFileRoute("/_app/breathe")({ component: BreathePage });

function BreathePage() {
  const [current, setCurrent] = useState<Meditation | null>(null);
  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-3xl text-pine">Тишина</h1>
        <p className="mt-1 text-sm text-muted">Короткие практики перед встречей или после тяжёлого дня. Только таймер и дыхание.</p>
      </div>
      <ul className="space-y-3">
        {MEDITATIONS.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              className="card w-full p-4 text-left transition-transform duration-150 active:scale-[0.96]"
              onClick={() => setCurrent(item)}
            >
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="font-display text-xl text-pine">{item.title}</h2>
                <span className="text-sm text-gold-deep tabular-nums">{item.minutes}</span>
              </div>
              <p className="mt-1 text-sm text-muted">{item.blurb}</p>
            </button>
          </li>
        ))}
      </ul>
      {current ? <BreathSession item={current} onClose={() => setCurrent(null)} /> : null}
    </div>
  );
}
