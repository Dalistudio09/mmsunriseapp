import { randomInt } from "node:crypto";
import type { Sql } from "@/lib/db";
import { planDeadline, reportDeadline, weekKey } from "./time.ts";

export const FINE_SKIP = 10_000;
export const FINE_LATE = 5_000;
export const FINE_HOT_SEAT = 5_000;
export const FINE_SABOTAGE = 10_000;

export type ViolationKind = "excused_skip" | "unexcused_skip" | "late" | "missed_hot_seat" | "sabotage";

const VIOLATION: Record<ViolationKind, { points: number; fine: number; counts: boolean }> = {
  excused_skip: { points: -15, fine: 0, counts: false },
  unexcused_skip: { points: -25, fine: FINE_SKIP, counts: true },
  late: { points: -15, fine: FINE_LATE, counts: false },
  missed_hot_seat: { points: -25, fine: FINE_HOT_SEAT, counts: false },
  sabotage: { points: -40, fine: FINE_SABOTAGE, counts: false },
};

export type RatingRow = {
  userId: string;
  displayName: string;
  points: number;
  rank: number;
  excluded: boolean;
};

export type FineRow = {
  id: number;
  userId: string;
  displayName: string;
  amountKzt: number;
  status: "unpaid" | "paid";
  kind: string;
};

export type ExclusionRow = {
  id: number;
  userId: string;
  displayName: string;
  reason: string;
  status: string;
  weekKey: string | null;
};

type EventRow = {
  user_id: string;
  points: number;
  created_at: unknown;
  voided_at: unknown;
  kind: string;
};

function iso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") return value;
  return "";
}

export function pointsAfterReset(events: { points: number; at: string; voided: boolean }[], resetAt: string | null): number {
  return events.reduce((sum, event) => {
    if (event.voided) return sum;
    if (resetAt && event.at <= resetAt) return sum;
    return sum + event.points;
  }, 0);
}

export async function insertEvent(
  sql: Sql,
  input: {
    groupId: string;
    userId: string;
    weekKey?: string | null;
    kind: string;
    points: number;
    fine?: number;
    note?: string;
    counts?: boolean;
    ref?: string | null;
    createdBy?: string | null;
  },
): Promise<number | null> {
  if (input.ref) {
    const existing = await sql<{ id: number }>`
      select id from rating_events
      where group_id = ${input.groupId} and ref = ${input.ref} and voided_at is null
      limit 1
    `;
    if (existing[0]) return existing[0].id;
  }
  const rows = await sql<{ id: number }>`
    insert into rating_events (group_id, user_id, week_key, kind, points, fine_kzt, note, counts_toward_exclusion, ref, created_by)
    values (
      ${input.groupId},
      ${input.userId},
      ${input.weekKey ?? null},
      ${input.kind},
      ${input.points},
      ${input.fine ?? 0},
      ${input.note ?? null},
      ${input.counts === true},
      ${input.ref ?? null},
      ${input.createdBy ?? null}
    )
    returning id
  `;
  const id = rows[0]?.id ?? null;
  if (id && (input.fine ?? 0) > 0) {
    await sql`
      insert into fines (group_id, user_id, rating_event_id, amount_kzt)
      values (${input.groupId}, ${input.userId}, ${id}, ${input.fine})
    `;
  }
  return id;
}

async function lastReset(sql: Sql, groupId: string, userId: string): Promise<string | null> {
  const rows = await sql<{ confirmed_at: unknown }>`
    select confirmed_at from exclusions
    where group_id = ${groupId} and user_id = ${userId} and status = 'confirmed'
    order by confirmed_at desc
    limit 1
  `;
  return rows[0] ? iso(rows[0].confirmed_at) : null;
}

export async function awardTask(sql: Sql, groupId: string, taskId: number, userId: string, kind: "solo" | "pair", actor: string) {
  const points = kind === "solo" ? 20 : 30;
  await insertEvent(sql, {
    groupId,
    userId,
    kind: kind === "solo" ? "task_solo" : "task_pair",
    points,
    ref: `task:${taskId}`,
    createdBy: actor,
    note: kind === "solo" ? "Одиночное задание" : "Парное задание",
  });
}

export async function voidTaskAward(sql: Sql, groupId: string, taskId: number) {
  await sql`
    update rating_events set voided_at = now()
    where group_id = ${groupId} and ref = ${`task:${taskId}`} and voided_at is null
  `;
}

export async function grantTimely(sql: Sql, groupId: string, userId: string, week: string) {
  const plans = await sql<{ created_at: unknown }>`
    select created_at from commitments
    where group_id = ${groupId} and user_id = ${userId} and week_key = ${week}
    order by created_at asc
    limit 1
  `;
  const reports = await sql<{ submitted_at: unknown }>`
    select submitted_at from reports
    where group_id = ${groupId} and user_id = ${userId} and week_key = ${week}
    limit 1
  `;
  const planAt = plans[0] ? new Date(iso(plans[0].created_at)).getTime() : NaN;
  const reportAt = reports[0] ? new Date(iso(reports[0].submitted_at)).getTime() : NaN;
  if (!Number.isFinite(planAt) || !Number.isFinite(reportAt)) return;
  if (planAt > planDeadline(week).getTime()) return;
  if (reportAt > reportDeadline(week).getTime()) return;
  await insertEvent(sql, {
    groupId,
    userId,
    weekKey: week,
    kind: "timely",
    points: 10,
    ref: `timely:${week}:${userId}`,
    note: "Своевременный план и отчёт",
  });
}

async function openExclusion(sql: Sql, groupId: string, userId: string, reason: string, week: string | null) {
  const pending = await sql<{ id: number }>`
    select id from exclusions
    where group_id = ${groupId} and user_id = ${userId} and status = 'pending' and reason = ${reason}
    limit 1
  `;
  if (pending.length) return;
  await sql`
    insert into exclusions (group_id, user_id, reason, week_key)
    values (${groupId}, ${userId}, ${reason}, ${week})
  `;
}

export async function markViolation(
  sql: Sql,
  input: { groupId: string; userId: string; kind: ViolationKind; note: string; actor: string; week: string },
) {
  const spec = VIOLATION[input.kind];
  await insertEvent(sql, {
    groupId: input.groupId,
    userId: input.userId,
    weekKey: input.week,
    kind: input.kind,
    points: spec.points,
    fine: spec.fine,
    counts: spec.counts,
    note: input.note,
    createdBy: input.actor,
  });
  if (input.kind !== "unexcused_skip") return;
  const reset = await lastReset(sql, input.groupId, input.userId);
  const rows = await sql<{ created_at: unknown }>`
    select created_at from rating_events
    where group_id = ${input.groupId}
      and user_id = ${input.userId}
      and kind = 'unexcused_skip'
      and voided_at is null
  `;
  const count = rows.filter((row) => !reset || iso(row.created_at) > reset).length;
  if (count >= 2) await openExclusion(sql, input.groupId, input.userId, "second_skip", input.week);
}

export async function scorePlan(sql: Sql, groupId: string, userId: string, week: string, points: number, actor: string) {
  const bounded = Math.min(20, Math.max(10, points));
  await sql`
    update rating_events set voided_at = now()
    where group_id = ${groupId} and user_id = ${userId} and week_key = ${week} and kind = 'plan_score' and voided_at is null
  `;
  await insertEvent(sql, {
    groupId,
    userId,
    weekKey: week,
    kind: "plan_score",
    points: bounded,
    ref: `plan:${week}:${userId}:${Date.now()}`,
    createdBy: actor,
    note: "Выполнение плана",
  });
}

export async function confirmExclusion(sql: Sql, groupId: string, exclusionId: number, actor: string, accept: boolean) {
  const rows = await sql<{ id: number; user_id: string; status: string }>`
    select id, user_id, status from exclusions where id = ${exclusionId} and group_id = ${groupId}
  `;
  const row = rows[0];
  if (!row || row.status !== "pending") return false;
  if (!accept) {
    await sql`update exclusions set status = 'rejected', confirmed_by = ${actor}, confirmed_at = now() where id = ${exclusionId}`;
    return true;
  }
  await sql`
    update exclusions set status = 'confirmed', confirmed_by = ${actor}, confirmed_at = now()
    where id = ${exclusionId}
  `;
  await sql`
    update members set excluded_at = now()
    where group_id = ${groupId} and user_id = ${row.user_id}
  `;
  return true;
}

export async function markFinePaid(sql: Sql, groupId: string, fineId: number, actor: string, paid: boolean) {
  await sql`
    update fines
    set status = ${paid ? "paid" : "unpaid"},
        paid_at = ${paid ? new Date().toISOString() : null},
        marked_by = ${actor}
    where id = ${fineId} and group_id = ${groupId}
  `;
}

export async function flagMissingPlans(sql: Sql, groupId: string, now = new Date()) {
  const week = weekKey(now);
  if (now.getTime() <= planDeadline(week).getTime()) return;
  const previous = weekKey(now, -1);
  const members = await sql<{ user_id: string }>`
    select user_id from members where group_id = ${groupId} and excluded_at is null
  `;
  for (const member of members) {
    const current = await sql<{ c: number }>`
      select count(*)::int as c from commitments
      where group_id = ${groupId} and user_id = ${member.user_id} and week_key = ${week}
    `;
    const prior = await sql<{ c: number }>`
      select count(*)::int as c from commitments
      where group_id = ${groupId} and user_id = ${member.user_id} and week_key = ${previous}
    `;
    if ((current[0]?.c ?? 0) === 0 && (prior[0]?.c ?? 0) === 0) {
      await openExclusion(sql, groupId, member.user_id, "no_plan", week);
    }
  }
}

export async function loadBoard(sql: Sql, groupId: string) {
  const members = await sql<{ user_id: string; display_name: string; excluded_at: unknown }>`
    select user_id, display_name, excluded_at from members where group_id = ${groupId} order by display_name asc
  `;
  const events = await sql<EventRow>`
    select user_id, points, created_at, voided_at, kind from rating_events where group_id = ${groupId}
  `;
  const resets = await sql<{ user_id: string; confirmed_at: unknown }>`
    select user_id, confirmed_at from exclusions
    where group_id = ${groupId} and status = 'confirmed' and confirmed_at is not null
  `;
  const resetOf = new Map<string, string>();
  for (const row of resets) {
    const at = iso(row.confirmed_at);
    const prev = resetOf.get(row.user_id);
    if (!prev || at > prev) resetOf.set(row.user_id, at);
  }
  const scored = members.map((member) => {
    const mine = events
      .filter((event) => event.user_id === member.user_id)
      .map((event) => ({ points: event.points, at: iso(event.created_at), voided: event.voided_at != null }));
    return {
      userId: member.user_id,
      displayName: member.display_name,
      points: pointsAfterReset(mine, resetOf.get(member.user_id) ?? null),
      excluded: member.excluded_at != null,
      rank: 0,
    };
  });
  scored.sort((a, b) => b.points - a.points || a.displayName.localeCompare(b.displayName, "ru"));
  scored.forEach((row, index) => {
    row.rank = index + 1;
  });
  const fineRows = await sql<{ id: number; user_id: string; display_name: string | null; amount_kzt: number; status: string; kind: string | null }>`
    select f.id, f.user_id, m.display_name, f.amount_kzt, f.status, e.kind
    from fines f
    left join members m on m.group_id = f.group_id and m.user_id = f.user_id
    left join rating_events e on e.id = f.rating_event_id
    where f.group_id = ${groupId}
    order by f.created_at desc
  `;
  const fines: FineRow[] = fineRows.map((row) => ({
    id: row.id,
    userId: row.user_id,
    displayName: row.display_name || "Участник",
    amountKzt: row.amount_kzt,
    status: row.status === "paid" ? "paid" : "unpaid",
    kind: row.kind || "",
  }));
  const exclusionRows = await sql<{ id: number; user_id: string; display_name: string | null; reason: string; status: string; week_key: string | null }>`
    select x.id, x.user_id, m.display_name, x.reason, x.status, x.week_key
    from exclusions x
    left join members m on m.group_id = x.group_id and m.user_id = x.user_id
    where x.group_id = ${groupId}
    order by x.created_at desc
  `;
  const exclusions: ExclusionRow[] = exclusionRows.map((row) => ({
    id: row.id,
    userId: row.user_id,
    displayName: row.display_name || "Участник",
    reason: row.reason,
    status: row.status,
    weekKey: row.week_key,
  }));
  const giftFund = fines.reduce((sum, fine) => sum + fine.amountKzt, 0);
  return { rows: scored satisfies RatingRow[], fines, exclusions, giftFund };
}

export function pickDrawWinner(ranked: { userId: string; points: number }[]): { userId: string; candidates: string[] } | null {
  const top = ranked.filter((row) => !Number.isNaN(row.points)).slice(0, 3);
  if (!top.length) return null;
  const candidates = top.map((row) => row.userId);
  return { userId: candidates[randomInt(candidates.length)]!, candidates };
}

export async function drawTop(sql: Sql, groupId: string, actor: string) {
  const board = await loadBoard(sql, groupId);
  const active = board.rows.filter((row) => !row.excluded);
  const picked = pickDrawWinner(active);
  if (!picked) return null;
  await sql`
    insert into draws (group_id, winner_user_id, candidates, drawn_by)
    values (${groupId}, ${picked.userId}, ${picked.candidates.join(",")}, ${actor})
  `;
  return picked;
}
