export type BreathPhase = {
  name: string;
  ms: number;
  scale: number;
  hint?: string;
};

export type Meditation = {
  id: string;
  title: string;
  minutes: string;
  blurb: string;
  totalMs: number;
  phases: BreathPhase[];
};

export const MEDITATIONS: Meditation[] = [
  {
    id: "box",
    title: "Квадрат",
    minutes: "4 мин",
    blurb: "Четыре равных такта, чтобы собрать внимание перед делом.",
    totalMs: 4 * 60 * 1000,
    phases: [
      { name: "Вдох", ms: 4000, scale: 1 },
      { name: "Пауза", ms: 4000, scale: 1 },
      { name: "Выдох", ms: 4000, scale: 0.72 },
      { name: "Пауза", ms: 4000, scale: 0.72 },
    ],
  },
  {
    id: "dawn",
    title: "Рассвет",
    minutes: "5 мин",
    blurb: "Мягкий вдох и длинный выдох. Утренний круг, без спешки.",
    totalMs: 5 * 60 * 1000,
    phases: [
      { name: "Вдох", ms: 4000, scale: 1, hint: "Свет только поднимается" },
      { name: "Выдох", ms: 6000, scale: 0.7, hint: "Отпустите плечи" },
    ],
  },
  {
    id: "call",
    title: "Перед встречей",
    minutes: "2 мин",
    blurb: "Коротко, чтобы зайти в круг собранным, а не запыхавшимся.",
    totalMs: 2 * 60 * 1000,
    phases: [
      { name: "Вдох", ms: 3000, scale: 1 },
      { name: "Пауза", ms: 3000, scale: 1, hint: "Одно намерение на встречу" },
      { name: "Выдох", ms: 3000, scale: 0.74 },
    ],
  },
  {
    id: "long",
    title: "Длинный выдох",
    minutes: "4 мин",
    blurb: "Снять спешку. Выдох вдвое длиннее вдоха.",
    totalMs: 4 * 60 * 1000,
    phases: [
      { name: "Вдох", ms: 4000, scale: 1 },
      { name: "Выдох", ms: 8000, scale: 0.68, hint: "Медленнее, чем хочется" },
    ],
  },
  {
    id: "thanks",
    title: "Три благодарности",
    minutes: "3 мин",
    blurb: "Тихий круг: человек, место, собственный шаг.",
    totalMs: 3 * 60 * 1000,
    phases: [
      { name: "Вдох", ms: 5000, scale: 1, hint: "Человек, которому тепло" },
      { name: "Выдох", ms: 5000, scale: 0.72, hint: "Поблагодарите его про себя" },
      { name: "Вдох", ms: 5000, scale: 1, hint: "Место, где вам спокойно" },
      { name: "Выдох", ms: 5000, scale: 0.72, hint: "Побудьте там секунду" },
      { name: "Вдох", ms: 5000, scale: 1, hint: "Ваш маленький шаг за неделю" },
      { name: "Выдох", ms: 5000, scale: 0.72, hint: "Отметьте его без оценки" },
    ],
  },
];
