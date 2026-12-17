const ZONE = "Asia/Almaty";

const WEEKDAY: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

export type AlmatyClock = {
  year: number;
  month: number;
  day: number;
  weekday: number;
  hour: number;
  minute: number;
};

export function almatyClock(from = new Date()): AlmatyClock {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(from);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const weekday = WEEKDAY[pick("weekday")] ?? 1;
  return {
    year: Number(pick("year")),
    month: Number(pick("month")),
    day: Number(pick("day")),
    weekday,
    hour: Number(pick("hour")),
    minute: Number(pick("minute")),
  };
}

function utcDate(year: number, month: number, day: number, shiftDays = 0): string {
  const stamp = Date.UTC(year, month - 1, day) + shiftDays * 86_400_000;
  return new Date(stamp).toISOString().slice(0, 10);
}

/** Monday of the Asia/Almaty week that contains `from`, as YYYY-MM-DD. */
export function weekKey(from = new Date(), shiftWeeks = 0): string {
  const clock = almatyClock(from);
  const mondayOffset = -(clock.weekday - 1) + shiftWeeks * 7;
  return utcDate(clock.year, clock.month, clock.day, mondayOffset);
}

/** Monday 20:00 Asia/Almaty of the given week key. */
export function planDeadline(week: string): Date {
  const [year, month, day] = week.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day, 15, 0, 0));
}

/** Saturday 23:59:59 Asia/Almaty of the given week key. */
export function reportDeadline(week: string): Date {
  const [year, month, day] = week.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day, 18, 59, 59) + 5 * 86_400_000);
}

export function isSundaySeriesStart(from: Date): boolean {
  return almatyClock(from).weekday === 7;
}

/** Seven weekly instants, snapped onto Sundays in Asia/Almaty, same clock time. */
export function sevenSundays(start: Date): Date[] {
  const clock = almatyClock(start);
  const add = clock.weekday === 7 ? 0 : 7 - clock.weekday;
  const first = start.getTime() + add * 86_400_000;
  return Array.from({ length: 7 }, (_, index) => new Date(first + index * 7 * 86_400_000));
}

export function almatyWeekday(from: Date): number {
  return almatyClock(from).weekday;
}
