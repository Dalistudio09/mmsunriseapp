import { format, isPast, isValid, parseISO } from "date-fns";
import { ru } from "date-fns/locale";
import type { Goal, Meeting, Place, Task } from "./types";

export function formatWhen(iso: string): string {
  const d = parseISO(iso);
  if (!isValid(d)) return iso;
  return format(d, "d MMMM, HH:mm", { locale: ru });
}

export function formatDay(day: string): string {
  const d = parseISO(day.length > 10 ? day : `${day}T00:00:00`);
  if (!isValid(d)) return day;
  return format(d, "d MMMM", { locale: ru });
}

export function deadlineLate(day: string | null, status: string): boolean {
  if (!day || status === "done") return false;
  const d = parseISO(`${day.slice(0, 10)}T23:59:59`);
  return isValid(d) && isPast(d);
}

export function stageLabel(progress: number): string {
  if (progress >= 100) return "Звезда на макушке";
  if (progress >= 90) return "Почти звезда";
  if (progress >= 70) return "Зажглись огни";
  if (progress >= 50) return "Гирлянда легла на ветки";
  if (progress >= 30) return "Появилась мишура";
  if (progress >= 8) return "Первые игрушки";
  return "Первая игрушка за первую цель";
}

export function nextMeeting(meetings: Meeting[]): Meeting | null {
  const now = Date.now() - 60 * 60 * 1000;
  const upcoming = meetings
    .filter((m) => new Date(m.startsAt).getTime() >= now)
    .sort((a, b) => +new Date(a.startsAt) - +new Date(b.startsAt));
  return upcoming[0] ?? null;
}

export function daysPhrase(iso: string): string {
  const ms = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(ms)) return "";
  const days = Math.ceil(ms / 86400000);
  if (days <= 0) return "сегодня";
  if (days === 1) return "завтра";
  const mod10 = days % 10;
  const mod100 = days % 100;
  const word = mod10 === 1 && mod100 !== 11 ? "день" : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14) ? "дня" : "дней";
  return `через ${days} ${word}`;
}

export function hoursUntil(iso: string): number {
  return (new Date(iso).getTime() - Date.now()) / 36e5;
}

export function daysUntil(iso: string): number {
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000);
}

export function daysLabel(iso: string): string {
  const days = daysUntil(iso);
  if (days <= 0) return "сегодня";
  if (days === 1) return "завтра";
  return `через ${days} дн.`;
}

export function twoGisUrl(place: Pick<Place, "name" | "address" | "lat" | "lng">): string {
  if (place.lat != null && place.lng != null) {
    return `https://2gis.kz/geo/${place.lng},${place.lat}`;
  }
  const q = [place.name, place.address].filter(Boolean).join(" ");
  return `https://2gis.kz/search/${encodeURIComponent(q)}`;
}

export function inviteLink(code: string): string {
  if (typeof window === "undefined") return `/join/${code}`;
  return `${window.location.origin}/join/${code}`;
}

export function memberPace(goals: Goal[], tasks: Task[], userId: string) {
  const mine = goals.filter((g) => g.ownerId === userId);
  const paired = tasks.filter((t) => t.assigneeA === userId || t.assigneeB === userId);
  const avg = mine.length
    ? Math.round(mine.reduce((sum, g) => sum + g.progress, 0) / mine.length)
    : 0;
  return {
    avg,
    goalsDone: mine.filter((g) => g.status === "done").length,
    goalsTotal: mine.length,
    tasksDone: paired.filter((t) => t.status === "done").length,
    tasksTotal: paired.length,
  };
}
