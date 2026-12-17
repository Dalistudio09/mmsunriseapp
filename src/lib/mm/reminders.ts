import { getSql } from "@/lib/db";
import { platformBotToken } from "./telegram-auth";
import { almatyClock, weekKey } from "./time.ts";
import { flagMissingPlans } from "./rating.ts";

const TOKEN_RE = /^\d+:[A-Za-z0-9_-]{20,}$/;

function groupChatId(): string {
  return process.env.TELEGRAM_GROUP_CHAT_ID?.trim() || "";
}

export function channelId(): string {
  return process.env.TELEGRAM_CHANNEL_ID?.trim() || "";
}

async function send(token: string, chatId: string, text: string): Promise<boolean> {
  if (!TOKEN_RE.test(token) || !/^-?\d{5,20}$/.test(chatId)) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 500) }),
      signal: AbortSignal.timeout(4000),
    });
    const data = (await res.json()) as { ok?: boolean };
    return Boolean(data.ok);
  } catch {
    return false;
  }
}

async function once(sql: Awaited<ReturnType<typeof getSql>>, ref: string, groupId: string): Promise<boolean> {
  const inserted = await sql<{ ref: string }>`
    insert into telegram_sent (group_id, ref) values (${groupId}, ${ref})
    on conflict do nothing
    returning ref
  `;
  return inserted.length > 0;
}

export async function runReminders(now = new Date()): Promise<{ sent: number; skipped: string | null }> {
  const token = platformBotToken();
  if (!token || !TOKEN_RE.test(token)) return { sent: 0, skipped: "Нет токена бота" };
  const sql = await getSql();
  const clock = almatyClock(now);
  const week = weekKey(now);
  let sent = 0;
  const groups = await sql<{ id: string }>`select id from groups`;
  const started = new Set(
    (await sql<{ telegram_id: string }>`select telegram_id from bot_starts`).map((row) => row.telegram_id),
  );

  for (const group of groups) {
    await flagMissingPlans(sql, group.id, now);
    const people = await sql<{ user_id: string; telegram_id: string | null }>`
      select m.user_id, p.telegram_id
      from members m
      join profiles p on p.user_id = m.user_id
      where m.group_id = ${group.id} and m.excluded_at is null
    `;
    const planDue = clock.weekday === 1 && clock.hour >= 12 && clock.hour < 20;
    const reportDue = clock.weekday === 6 && clock.hour >= 9 && clock.hour < 20;
    for (const person of people) {
      if (!person.telegram_id || !started.has(person.telegram_id)) continue;
      if (planDue) {
        const plans = await sql<{ c: number }>`
          select count(*)::int as c from commitments
          where group_id = ${group.id} and user_id = ${person.user_id} and week_key = ${week}
        `;
        if ((plans[0]?.c ?? 0) === 0 && (await once(sql, `plan:${week}:${person.user_id}`, group.id))) {
          if (await send(token, person.telegram_id, "Mastermind sunrise\nДо 20:00 по времени Караганды нужен план на неделю.")) sent += 1;
        }
      }
      if (reportDue) {
        const reports = await sql<{ c: number }>`
          select count(*)::int as c from reports
          where group_id = ${group.id} and user_id = ${person.user_id} and week_key = ${week}
        `;
        if ((reports[0]?.c ?? 0) === 0 && (await once(sql, `report:${week}:${person.user_id}`, group.id))) {
          if (await send(token, person.telegram_id, "Mastermind sunrise\nСегодня суббота: отчёт о проделанной работе.")) sent += 1;
        }
      }
    }

    const meetings = await sql<{ id: number; title: string; starts_at: unknown }>`
      select id, title, starts_at from meetings
      where group_id = ${group.id} and starts_at > now() and starts_at < now() + interval '30 hours'
    `;
    for (const meeting of meetings) {
      const starts = meeting.starts_at instanceof Date ? meeting.starts_at : new Date(String(meeting.starts_at));
      const hours = (starts.getTime() - now.getTime()) / 36e5;
      const kind = hours >= 23 && hours <= 25 ? "eve" : hours >= 0.8 && hours <= 1.2 ? "hour" : "";
      if (!kind) continue;
      const text =
        kind === "eve"
          ? `Mastermind sunrise\nЗавтра встреча: ${meeting.title}`
          : `Mastermind sunrise\nЧерез час встреча: ${meeting.title}`;
      if (await once(sql, `${kind}:${meeting.id}`, group.id)) {
        const chat = groupChatId();
        if (chat && (await send(token, chat, text))) sent += 1;
        for (const person of people) {
          if (!person.telegram_id || !started.has(person.telegram_id)) continue;
          if (await send(token, person.telegram_id, text)) sent += 1;
        }
      }
    }
  }
  return { sent, skipped: null };
}
