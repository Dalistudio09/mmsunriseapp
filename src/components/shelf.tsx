import { useEffect, useRef, useState } from "react";
import type { BadgeCard } from "@/lib/mm/types";

export function BadgeShelf({ badges }: { badges: BadgeCard[] }) {
  const seen = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<string[]>([]);
  useEffect(() => {
    const earned = badges.filter((badge) => badge.earned).map((badge) => badge.id);
    if (!seen.current) {
      seen.current = new Set(earned);
      return;
    }
    const born = earned.filter((id) => !seen.current?.has(id));
    seen.current = new Set(earned);
    if (born.length) setFresh(born);
  }, [badges]);

  return (
    <section className="space-y-2">
      <h3 className="font-display text-xl text-pine">Полка достижений</h3>
      <ul className="shelf grid grid-cols-2 gap-2 rounded-3xl p-3">
        {badges.map((badge) => (
          <li
            key={badge.id}
            className={`badge-pop rounded-2xl border px-3 py-3 ${badge.earned ? "border-gold bg-paper" : "border-dashed border-line bg-cream"} ${fresh.includes(badge.id) ? "badge-pop" : ""}`}
          >
            <p className={`text-sm font-semibold ${badge.earned ? "text-pine" : "text-muted"}`}>
              {badge.earned ? badge.title : "Силуэт"}
            </p>
            <p className="mt-1 text-xs text-muted">{badge.earned ? "На полке" : badge.hint}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
