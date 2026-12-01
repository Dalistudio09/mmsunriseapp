export const DIRECTION_KINDS = [
  "money_business",
  "money_career",
  "health",
  "family",
  "growth",
  "other",
] as const;

export type DirectionKind = (typeof DIRECTION_KINDS)[number];

export const DIRECTION_LABELS: Record<Exclude<DirectionKind, "other">, string> = {
  money_business: "Деньги · Бизнес",
  money_career: "Деньги · Карьера",
  health: "Здоровье",
  family: "Семья / Отношения",
  growth: "Развитие / Обучение",
};

export function isDirectionKind(value: string): value is DirectionKind {
  return (DIRECTION_KINDS as readonly string[]).includes(value);
}

export function canonicalLabel(kind: Exclude<DirectionKind, "other">): string {
  return DIRECTION_LABELS[kind];
}

export function shortTitle(kind: DirectionKind, label: string): string {
  if (kind === "money_business") return "Бизнес";
  if (kind === "money_career") return "Карьера";
  return label;
}
