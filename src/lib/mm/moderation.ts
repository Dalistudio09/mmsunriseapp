import { createServerFn } from "@tanstack/react-start";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { reloadFor, requireCurator } from "./api";
import {
  confirmExclusion,
  drawTop,
  markFinePaid,
  markViolation,
  scorePlan,
  type ViolationKind,
} from "./rating";
import { almatyWeekday, weekKey } from "./time";
import type { ActionResult } from "./types";

function bag(input: unknown): Record<string, unknown> {
  if (input && typeof input === "object" && !Array.isArray(input)) return input as Record<string, unknown>;
  return {};
}

function str(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function gid(data: Record<string, unknown>): string | null {
  const value = data.groupId;
  return typeof value === "string" && /^[0-9a-f-]{16,64}$/i.test(value) ? value : null;
}

const KINDS: ViolationKind[] = ["excused_skip", "unexcused_skip", "late", "missed_hot_seat", "sabotage"];

async function done(userId: string, notice: string | null = null): Promise<ActionResult> {
  return { ok: true, state: await reloadFor(userId), notice };
}

export const submitReport = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) => {
    const groupId = gid(data);
    const body = str(data.body, 800);
    if (!groupId || body.length < 2) return { ok: false as const, error: "Напишите отчёт" };
    const sql = await getSql();
    const week = weekKey();
    await sql`
      insert into reports (group_id, user_id, week_key, body)
      values (${groupId}, ${context.userId}, ${week}, ${body})
      on conflict (group_id, user_id, week_key) do update set body = ${body}, submitted_at = now()
    `;
    return done(context.userId, "Отчёт сохранён");
  });

export const markMember = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) => {
    const groupId = gid(data);
    const userId = str(data.userId, 80);
    const kind = KINDS.find((item) => item === data.kind);
    const note = str(data.note, 200);
    if (!groupId || !userId || !kind) return { ok: false as const, error: "Не хватает данных" };
    const denied = await requireCurator(context.userId, groupId);
    if (denied) return { ok: false as const, error: denied };
    const sql = await getSql();
    await markViolation(sql, { groupId, userId, kind, note, actor: context.userId, week: weekKey() });
    return done(context.userId, "Отметка в рейтинге");
  });

export const setPlanScore = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) => {
    const groupId = gid(data);
    const userId = str(data.userId, 80);
    const points = Number(data.points);
    if (!groupId || !userId || !Number.isInteger(points) || points < 10 || points > 20) {
      return { ok: false as const, error: "Оценка от 10 до 20" };
    }
    const denied = await requireCurator(context.userId, groupId);
    if (denied) return { ok: false as const, error: denied };
    const sql = await getSql();
    await scorePlan(sql, groupId, userId, weekKey(), points, context.userId);
    return done(context.userId, "Оценка плана записана");
  });

export const decideExclusion = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) => {
    const groupId = gid(data);
    const id = Number(data.exclusionId);
    if (!groupId || !Number.isInteger(id)) return { ok: false as const, error: "Исключение не найдено" };
    const denied = await requireCurator(context.userId, groupId);
    if (denied) return { ok: false as const, error: denied };
    const sql = await getSql();
    const ok = await confirmExclusion(sql, groupId, id, context.userId, data.accept === true);
    if (!ok) return { ok: false as const, error: "Это решение уже принято" };
    return done(context.userId, data.accept === true ? "Исключение подтверждено, рейтинг обнулён" : "Исключение отклонено");
  });

export const setFinePaid = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) => {
    const groupId = gid(data);
    const id = Number(data.fineId);
    if (!groupId || !Number.isInteger(id)) return { ok: false as const, error: "Штраф не найден" };
    const denied = await requireCurator(context.userId, groupId);
    if (denied) return { ok: false as const, error: denied };
    const sql = await getSql();
    await markFinePaid(sql, groupId, id, context.userId, data.paid !== false);
    return done(context.userId, "Статус штрафа обновлён");
  });

export const runDraw = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) => {
    const groupId = gid(data);
    if (!groupId) return { ok: false as const, error: "Группа не найдена" };
    const denied = await requireCurator(context.userId, groupId);
    if (denied) return { ok: false as const, error: denied };
    const sql = await getSql();
    const picked = await drawTop(sql, groupId, context.userId);
    if (!picked) return { ok: false as const, error: "Некого разыгрывать" };
    return done(context.userId, "Подарок разыгран");
  });

export const bookHotSeat = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) => {
    const groupId = gid(data);
    const userId = str(data.userId, 80);
    const starts = str(data.startsAt, 40);
    const when = new Date(starts);
    if (!groupId || !userId || Number.isNaN(when.getTime())) return { ok: false as const, error: "Укажите участника и время" };
    const day = almatyWeekday(when);
    if (day < 2 || day > 4) return { ok: false as const, error: "Горячий стул ставится со вторника по четверг" };
    const denied = await requireCurator(context.userId, groupId);
    if (denied) return { ok: false as const, error: denied };
    const sql = await getSql();
    const tracks = await sql<{ curator_kind: string | null }>`
      select curator_kind from members where group_id = ${groupId} and user_id = ${context.userId}
    `;
    if (tracks[0]?.curator_kind === "offline") return { ok: false as const, error: "Слот ставит онлайн-куратор" };
    await sql`
      insert into hot_seat_slots (group_id, user_id, starts_at, created_by)
      values (${groupId}, ${userId}, ${when.toISOString()}, ${context.userId})
    `;
    return done(context.userId, "Слот горячего стула поставлен");
  });

export const saveHotSeatBrief = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) => {
    const groupId = gid(data);
    const id = Number(data.slotId);
    const problem = str(data.problem, 400);
    const tried = str(data.tried, 400);
    const desired = str(data.desired, 400);
    if (!groupId || !Number.isInteger(id) || problem.length < 2) return { ok: false as const, error: "Опишите, в чём проблема" };
    const sql = await getSql();
    const rows = await sql<{ user_id: string }>`
      select user_id from hot_seat_slots where id = ${id} and group_id = ${groupId}
    `;
    if (rows[0]?.user_id !== context.userId) return { ok: false as const, error: "Это чужой слот" };
    await sql`
      update hot_seat_slots set problem = ${problem}, tried = ${tried}, desired = ${desired}
      where id = ${id} and group_id = ${groupId}
    `;
    return done(context.userId, "Заметка к слоту сохранена");
  });

export const setCuratorTrack = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) => {
    const groupId = gid(data);
    const userId = str(data.userId, 80);
    const kind = data.kind === "offline" || data.kind === "online" || data.kind === "both" || data.kind === "member" ? data.kind : "";
    if (!groupId || !userId || !kind) return { ok: false as const, error: "Укажите роль" };
    const sql = await getSql();
    const owners = await sql<{ platform_role: string | null }>`
      select platform_role from profiles where user_id = ${context.userId}
    `;
    if (owners[0]?.platform_role !== "owner") return { ok: false as const, error: "Роли назначает владелец" };
    if (kind === "member") {
      await sql`update members set role = 'member', curator_kind = null where group_id = ${groupId} and user_id = ${userId}`;
    } else {
      await sql`
        update members set role = 'curator', curator_kind = ${kind}
        where group_id = ${groupId} and user_id = ${userId}
      `;
      await sql`update profiles set platform_role = 'curator' where user_id = ${userId} and platform_role <> 'owner'`;
    }
    return done(context.userId, "Роль обновлена");
  });
