import { createServerFn } from "@tanstack/react-start";
import { getSql, type Sql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import type {
  ActionResult,
  ActiveGroup,
  AppNotification,
  BotTestResult,
  Comment,
  Direction,
  Goal,
  GroupState,
  Meeting,
  Member,
  MemberLogResult,
  Place,
  PlatformRole,
  ReactionChip,
  ReactionKind,
  Role,
  Task,
} from "./types";
import { canonicalLabel, isDirectionKind, type DirectionKind } from "./directions";
import { badgesFrom, loadCycle, weekKey } from "./cycle";
import { awardTask, grantTimely, loadBoard, voidTaskAward } from "./rating";
import { OWNER_TELEGRAM_ID, platformBotToken, verifyInitData } from "./telegram-auth";
import { sevenSundays } from "./time";

const KINDS: ReactionKind[] = ["warm", "bravo", "spark", "together"];
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const TOKEN_RE = /^\d+:[A-Za-z0-9_-]{20,}$/;
const CHAT_ID_RE = /^-?\d{5,20}$/;

type Bag = Record<string, unknown>;

function bag(input: unknown): Bag {
  if (input && typeof input === "object" && !Array.isArray(input)) return input as Bag;
  return {};
}

function str(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function raw(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function int(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  return Number.isInteger(n) ? n : null;
}

function gid(data: Bag): string | null {
  const v = data.groupId;
  return typeof v === "string" && /^[0-9a-f-]{16,64}$/i.test(v) ? v : null;
}

function isoOf(value: unknown): string | null {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return null;
}

function dayOf(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value === "string") return value.slice(0, 10);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return null;
}

function num(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function asRole(value: string): Role {
  return value === "curator" ? "curator" : "member";
}

function asPlatform(value: string | null | undefined): PlatformRole {
  if (value === "owner" || value === "curator") return value;
  return "user";
}

function effectiveRole(stored: Role, platform: PlatformRole): Role {
  if (stored === "curator" && (platform === "owner" || platform === "curator")) return "curator";
  return "member";
}

function randomCode(len = 6): string {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  let out = "";
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return out;
}

function fail(error: string): ActionResult {
  return { ok: false, error };
}

function ok(state: GroupState, notice: string | null = null): ActionResult {
  return { ok: true, state, notice };
}

function wrap(fn: () => Promise<ActionResult>): Promise<ActionResult> {
  return fn().catch((error: unknown) => {
    console.error(error);
    return { ok: false, error: "Что-то пошло не так. Попробуйте ещё раз." };
  });
}

async function freshInvite(sql: Sql): Promise<string> {
  for (let i = 0; i < 6; i += 1) {
    const code = randomCode();
    const rows = await sql<{ id: string }>`select id from groups where invite_code = ${code}`;
    if (!rows.length) return code;
  }
  return randomCode(8);
}

async function freshFriend(sql: Sql): Promise<string> {
  for (let i = 0; i < 6; i += 1) {
    const code = randomCode();
    const rows = await sql<{ user_id: string }>`select user_id from profiles where friend_code = ${code}`;
    if (!rows.length) return code;
  }
  return randomCode(8);
}

type Membership = {
  role: Role;
  displayName: string;
  kind: "offline" | "online" | "both" | null;
  excluded: boolean;
};

function asKind(value: string | null | undefined): Membership["kind"] {
  if (value === "offline" || value === "online" || value === "both") return value;
  return null;
}

function canMeetings(me: Membership): boolean {
  return me.role === "curator" && !me.excluded && (me.kind === "offline" || me.kind === "both" || me.kind == null);
}

function canOnline(me: Membership): boolean {
  return me.role === "curator" && !me.excluded && (me.kind === "online" || me.kind === "both" || me.kind == null);
}

async function memberOf(sql: Sql, groupId: string, userId: string): Promise<Membership | null> {
  const rows = await sql<{
    role: string;
    display_name: string;
    platform_role: string | null;
    blocked: boolean | null;
    curator_kind: string | null;
    excluded_at: unknown;
  }>`
    select m.role, m.display_name, p.platform_role, p.blocked, m.curator_kind, m.excluded_at
    from members m
    left join profiles p on p.user_id = m.user_id
    where m.group_id = ${groupId} and m.user_id = ${userId}
  `;
  const row = rows[0];
  if (!row || row.blocked === true) return null;
  return {
    role: effectiveRole(asRole(row.role), asPlatform(row.platform_role)),
    displayName: row.display_name,
    kind: asKind(row.curator_kind),
    excluded: row.excluded_at != null,
  };
}

async function applyVerifiedTelegram(sql: Sql, userId: string, telegramId: string) {
  if (telegramId === OWNER_TELEGRAM_ID) {
    await sql`update profiles set telegram_id = null where telegram_id = ${OWNER_TELEGRAM_ID} and user_id <> ${userId}`;
    await sql`update profiles set platform_role = 'user' where platform_role = 'owner' and user_id <> ${userId}`;
    await sql`update profiles set telegram_id = ${telegramId}, platform_role = 'owner' where user_id = ${userId}`;
    return;
  }
  const taken = await sql<{ user_id: string }>`
    select user_id from profiles where telegram_id = ${telegramId} and user_id <> ${userId}
  `;
  if (taken.length) return;
  await sql`update profiles set telegram_id = ${telegramId} where user_id = ${userId}`;
  await sql`
    update profiles set platform_role = 'user'
    where user_id = ${userId} and platform_role = 'owner'
  `;
}

async function accountOf(sql: Sql, userId: string) {
  const rows = await sql<{ platform_role: string | null; blocked: boolean | null }>`
    select platform_role, blocked from profiles where user_id = ${userId}
  `;
  return {
    platformRole: asPlatform(rows[0]?.platform_role),
    blocked: rows[0]?.blocked === true,
  };
}

async function loadDirectory(sql: Sql) {
  const people = await sql<{
    user_id: string;
    display_name: string;
    friend_code: string;
    platform_role: string | null;
    blocked: boolean | null;
  }>`
    select user_id, display_name, friend_code, platform_role, blocked
    from profiles
    order by created_at asc
  `;
  const memberships = await sql<{ user_id: string; group_id: string; name: string; role: string }>`
    select m.user_id, m.group_id, g.name, m.role
    from members m
    join groups g on g.id = m.group_id
    order by g.name asc
  `;
  return people.map((person) => ({
    userId: person.user_id,
    displayName: person.display_name,
    friendCode: person.friend_code,
    platformRole: asPlatform(person.platform_role),
    blocked: person.blocked === true,
    groups: memberships
      .filter((row) => row.user_id === person.user_id)
      .map((row) => ({ id: row.group_id, name: row.name, leads: row.role === "curator" })),
  }));
}

async function logEvent(sql: Sql, groupId: string, userId: string, kind: string, summary: string) {
  await sql`
    insert into events (group_id, user_id, kind, summary)
    values (${groupId}, ${userId}, ${kind}, ${summary.slice(0, 200)})
  `;
}

async function notifyUsers(
  sql: Sql,
  userIds: string[],
  groupId: string,
  kind: string,
  title: string,
  body: string,
) {
  const unique = [...new Set(userIds)].filter(Boolean);
  for (const uid of unique) {
    await sql`
      insert into notifications (user_id, group_id, kind, title, body)
      values (${uid}, ${groupId}, ${kind}, ${title}, ${body.slice(0, 240)})
    `;
  }
}

async function sendToGroup(sql: Sql, groupId: string, text: string): Promise<string | null> {
  const rows = await sql<{ bot_token: string | null; telegram_chat_id: string | null }>`
    select bot_token, telegram_chat_id from groups where id = ${groupId}
  `;
  const token = rows[0]?.bot_token;
  const chatId = rows[0]?.telegram_chat_id;
  if (!token || !chatId) return null;
  if (!TOKEN_RE.test(token)) return "Токен бота выглядит неверно";
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 500) }),
      signal: AbortSignal.timeout(3500),
    });
    const data = (await res.json()) as { ok?: boolean; description?: string };
    if (!data.ok) return data.description || "Telegram не принял сообщение";
    return null;
  } catch {
    return "Нет связи с Telegram";
  }
}

async function remindUpcoming(sql: Sql, groupId: string, userId: string) {
  const meetings = await sql<{ id: number; title: string }>`
    select id, title from meetings
    where group_id = ${groupId}
      and starts_at > now()
      and starts_at < now() + interval '36 hours'
  `;
  for (const meeting of meetings) {
    const ref = `soon:${meeting.id}`;
    const existing = await sql<{ id: number }>`
      select id from notifications where user_id = ${userId} and ref = ${ref} limit 1
    `;
    if (!existing.length) {
      await sql`
        insert into notifications (user_id, group_id, kind, title, body, ref)
        values (${userId}, ${groupId}, 'meeting_soon', ${"Скоро встреча"}, ${meeting.title}, ${ref})
      `;
    }
    const inserted = await sql<{ ref: string }>`
      insert into telegram_sent (group_id, ref) values (${groupId}, ${ref})
      on conflict do nothing
      returning ref
    `;
    if (inserted.length) {
      await sendToGroup(sql, groupId, `Mastermind sunrise\nСкоро встреча: ${meeting.title}`);
    }
  }
}

async function remindCycle(sql: Sql, groupId: string, userId: string, meetings: Meeting[]) {
  const upcoming = meetings
    .filter((meeting) => new Date(meeting.startsAt).getTime() > Date.now() - 30 * 60 * 1000)
    .sort((a, b) => +new Date(a.startsAt) - +new Date(b.startsAt))[0];
  if (!upcoming) return;
  const hours = (new Date(upcoming.startsAt).getTime() - Date.now()) / 36e5;
  const marks: { ref: string; title: string; body: string; when: boolean }[] = [
    {
      ref: `mid:${upcoming.id}`,
      title: "Середина недели",
      body: "Как продвигаются обязательства?",
      when: hours >= 48 && hours <= 120,
    },
    {
      ref: `eve:${upcoming.id}`,
      title: "До встречи сутки",
      body: "Отметь, что сделал, до встречи",
      when: hours >= 12 && hours <= 30,
    },
    {
      ref: `hour:${upcoming.id}`,
      title: "Скоро встреча",
      body: `${upcoming.title} начнётся в ближайший час`,
      when: hours >= 0.4 && hours <= 1.4,
    },
  ];
  for (const mark of marks) {
    if (!mark.when) continue;
    const existing = await sql<{ id: number }>`
      select id from notifications where user_id = ${userId} and ref = ${mark.ref} limit 1
    `;
    if (!existing.length) {
      await sql`
        insert into notifications (user_id, group_id, kind, title, body, ref)
        values (${userId}, ${groupId}, 'cycle', ${mark.title}, ${mark.body}, ${mark.ref})
      `;
    }
    const inserted = await sql<{ ref: string }>`
      insert into telegram_sent (group_id, ref) values (${groupId}, ${mark.ref})
      on conflict do nothing
      returning ref
    `;
    if (inserted.length) await sendToGroup(sql, groupId, `Mastermind sunrise\n${mark.body}`);
  }
}

function mapComments(
  rows: { id: number; target_type: string; target_id: number; user_id: string; body: string; created_at: unknown; author_name: string | null }[],
  type: string,
  id: number,
): Comment[] {
  return rows
    .filter((row) => row.target_type === type && row.target_id === id)
    .slice(-12)
    .map((row) => ({
      id: row.id,
      userId: row.user_id,
      authorName: row.author_name || "Участник",
      body: row.body,
      createdAt: isoOf(row.created_at) ?? "",
    }));
}

function mapReactions(
  rows: { target_type: string; target_id: number; user_id: string; kind: string }[],
  type: string,
  id: number,
  userId: string,
): ReactionChip[] {
  return KINDS.map((kind) => {
    const matched = rows.filter((row) => row.target_type === type && row.target_id === id && row.kind === kind);
    return { kind, count: matched.length, mine: matched.some((row) => row.user_id === userId) };
  });
}

function groupProgress(
  goals: { progress: number }[],
  tasks: { status: string }[],
  commitScore: number | null = null,
): number {
  const hasGoals = goals.length > 0;
  const hasTasks = tasks.length > 0;
  const goalsAvg = hasGoals ? goals.reduce((sum, goal) => sum + goal.progress, 0) / goals.length : 0;
  const tasksAvg = hasTasks ? (tasks.filter((task) => task.status === "done").length / tasks.length) * 100 : 0;
  const base = hasGoals && hasTasks ? goalsAvg * 0.7 + tasksAvg * 0.3 : hasGoals ? goalsAvg : hasTasks ? tasksAvg : 0;
  if (commitScore == null) return Math.round(base);
  if (!hasGoals && !hasTasks) return commitScore;
  return Math.round(base * 0.65 + commitScore * 0.35);
}

async function ensureProfile(sql: Sql, userId: string, hint: string) {
  const existing = await sql<{
    user_id: string;
    display_name: string;
    friend_code: string;
    active_group_id: string | null;
  }>`
    select user_id, display_name, friend_code, active_group_id from profiles where user_id = ${userId}
  `;
  if (existing[0]) return existing[0];
  const friend = await freshFriend(sql);
  const name = str(hint, 40) || "Участник";
  await sql`
    insert into profiles (user_id, display_name, friend_code) values (${userId}, ${name}, ${friend})
  `;
  return { user_id: userId, display_name: name, friend_code: friend, active_group_id: null as string | null };
}

async function ownerPulse(sql: Sql) {
  const rows = await sql<{ groups: number; members: number; done: number; total: number; attendance: number }>`
    select
      (select count(*)::int from groups) as groups,
      (select count(*)::int from members) as members,
      (select count(*)::int from commitments where status = 'done') as done,
      (select count(*)::int from commitments) as total,
      (select count(*)::int from presence where present = true) as attendance
  `;
  const row = rows[0];
  return {
    groups: row?.groups ?? 0,
    members: row?.members ?? 0,
    commitmentsDone: row?.done ?? 0,
    commitmentsTotal: row?.total ?? 0,
    attendance: row?.attendance ?? 0,
  };
}

async function rememberBadges(
  sql: Sql,
  groupId: string,
  userId: string,
  badges: { id: string; title: string; hint: string; earned: boolean }[],
  already: Set<string>,
): Promise<AppNotification[]> {
  const fresh: AppNotification[] = [];
  for (const badge of badges) {
    if (!badge.earned || already.has(badge.id)) continue;
    const inserted = await sql<{ badge_id: string }>`
      insert into badge_earned (user_id, badge_id, group_id)
      values (${userId}, ${badge.id}, ${groupId})
      on conflict do nothing
      returning badge_id
    `;
    if (!inserted.length) continue;
    const notes = await sql<{ id: number; created_at: unknown }>`
      insert into notifications (user_id, group_id, kind, title, body)
      values (${userId}, ${groupId}, 'badge', 'Полка достижений', ${`«${badge.title}». ${badge.hint}`.slice(0, 240)})
      returning id, created_at
    `;
    if (notes[0]) {
      fresh.push({
        id: notes[0].id,
        kind: "badge",
        title: "Полка достижений",
        body: `«${badge.title}». ${badge.hint}`,
        createdAt: isoOf(notes[0].created_at) ?? "",
        read: false,
      });
    }
    void pingBadge(sql, groupId, userId, badge.title, badge.hint);
  }
  return fresh;
}

async function pingBadge(sql: Sql, groupId: string, userId: string, title: string, hint: string) {
  const people = await sql<{ telegram_id: string | null }>`
    select telegram_id from profiles where user_id = ${userId}
  `;
  const bots = await sql<{ bot_token: string | null }>`
    select bot_token from groups where id = ${groupId}
  `;
  const chat = people[0]?.telegram_id;
  const token = bots[0]?.bot_token;
  if (!chat || !token || !TOKEN_RE.test(token)) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: chat,
        text: `Полка достижений\n«${title}». ${hint}`.slice(0, 500),
      }),
      signal: AbortSignal.timeout(2500),
    });
  } catch {
    /* badge still stands without the bot */
  }
}

async function snapshot(sql: Sql, userId: string, hint: string, verifiedTelegramId = "", photo = ""): Promise<GroupState> {
  const profile = await ensureProfile(sql, userId, hint);
  if (verifiedTelegramId) await applyVerifiedTelegram(sql, userId, verifiedTelegramId);
  if (photo.startsWith("https://")) {
    await sql`update profiles set photo_url = ${photo} where user_id = ${userId}`;
  }
  const account = await accountOf(sql, userId);
  const me = {
    userId,
    displayName: profile.display_name,
    friendCode: profile.friend_code,
    platformRole: account.platformRole,
    blocked: account.blocked,
    helpNeed: null as string | null,
  };
  if (account.blocked) {
    return { me, groups: [], active: null, directory: null, stats: null };
  }
  const directory = account.platformRole === "owner" ? await loadDirectory(sql) : null;
  const stats = account.platformRole === "owner" ? await ownerPulse(sql) : null;
  const groups = await sql<{ id: string; name: string; role: string }>`
    select g.id, g.name, m.role
    from members m
    join groups g on g.id = m.group_id
    where m.user_id = ${userId}
    order by m.joined_at desc
  `;
  let activeId = profile.active_group_id;
  if (activeId && !groups.some((group) => group.id === activeId)) activeId = null;
  if (!activeId && groups[0]) activeId = groups[0].id;
  if (activeId !== profile.active_group_id) {
    await sql`update profiles set active_group_id = ${activeId} where user_id = ${userId}`;
  }

  const base: GroupState = {
    me,
    groups: groups.map((group) => ({
      id: group.id,
      name: group.name,
      role: effectiveRole(asRole(group.role), account.platformRole),
    })),
    active: null,
    directory,
    stats,
  };
  if (!activeId) return base;

  await remindUpcoming(sql, activeId, userId);

  const [memberRows, goalRows, taskRows, placeRows, meetingRows, commentRows, reactionRows, noteRows, unreadRows, metaRows, directionRows] =
    await Promise.all([
      sql<{
        user_id: string;
        display_name: string;
        role: string;
        friend_code: string | null;
        platform_role: string | null;
        blocked: boolean | null;
        curator_kind: string | null;
        excluded_at: unknown;
      }>`
        select m.user_id, m.display_name, m.role, p.friend_code, p.platform_role, p.blocked, m.curator_kind, m.excluded_at
        from members m
        left join profiles p on p.user_id = m.user_id
        where m.group_id = ${activeId}
        order by case when m.role = 'curator' then 0 else 1 end, m.joined_at asc
      `,
      sql<{
        id: number;
        owner_id: string | null;
        direction_id: number | null;
        title: string;
        deadline: unknown;
        status: string;
        progress: number;
        created_at: unknown;
        done_at: unknown;
        owner_name: string | null;
      }>`
        select g.id, g.owner_id, g.direction_id, g.title, g.deadline, g.status, g.progress, g.created_at, g.done_at,
               pr.display_name as owner_name
        from goals g
        left join profiles pr on pr.user_id = g.owner_id
        where g.group_id = ${activeId}
        order by case when g.owner_id is null then 0 else 1 end, g.created_at desc
      `,
      sql<{
        id: number;
        title: string;
        description: string | null;
        assignee_a: string;
        assignee_b: string | null;
        task_kind: string | null;
        status: string;
        done_at: unknown;
        created_at: unknown;
        name_a: string | null;
        name_b: string | null;
      }>`
        select t.id, t.title, t.description, t.assignee_a, t.assignee_b, t.task_kind, t.status, t.done_at, t.created_at,
               pa.display_name as name_a, pb.display_name as name_b
        from tasks t
        left join profiles pa on pa.user_id = t.assignee_a
        left join profiles pb on pb.user_id = t.assignee_b
        where t.group_id = ${activeId}
        order by case when t.status = 'open' then 0 else 1 end, t.created_at desc
      `,
      sql<{
        id: number;
        name: string;
        address: string | null;
        lat: unknown;
        lng: unknown;
        proposed_name: string | null;
      }>`
        select pl.id, pl.name, pl.address, pl.lat, pl.lng, pr.display_name as proposed_name
        from places pl
        left join profiles pr on pr.user_id = pl.proposed_by
        where pl.group_id = ${activeId}
        order by pl.created_at desc
      `,
      sql<{
        id: number;
        title: string;
        starts_at: unknown;
        place_id: number | null;
        notes: string | null;
        place_name: string | null;
        format: string | null;
        join_url: string | null;
        repeat_rule: string | null;
        hot_seats: string | null;
        seat_minutes: number | null;
      }>`
        select mt.id, mt.title, mt.starts_at, mt.place_id, mt.notes, p.name as place_name,
               mt.format, mt.join_url, mt.repeat_rule, mt.hot_seats, mt.seat_minutes
        from meetings mt
        left join places p on p.id = mt.place_id
        where mt.group_id = ${activeId}
        order by mt.starts_at asc
      `,
      sql<{
        id: number;
        target_type: string;
        target_id: number;
        user_id: string;
        body: string;
        created_at: unknown;
        author_name: string | null;
      }>`
        select c.id, c.target_type, c.target_id, c.user_id, c.body, c.created_at, pr.display_name as author_name
        from comments c
        left join profiles pr on pr.user_id = c.user_id
        where c.group_id = ${activeId}
        order by c.created_at asc
      `,
      sql<{ target_type: string; target_id: number; user_id: string; kind: string }>`
        select target_type, target_id, user_id, kind from reactions where group_id = ${activeId}
      `,
      sql<{ id: number; kind: string; title: string; body: string; created_at: unknown; read_at: unknown }>`
        select id, kind, title, body, created_at, read_at
        from notifications
        where user_id = ${userId} and group_id = ${activeId}
        order by created_at desc
        limit 30
      `,
      sql<{ c: number }>`
        select count(*)::int as c from notifications
        where user_id = ${userId} and group_id = ${activeId} and read_at is null
      `,
      sql<{
        name: string;
        invite_code: string;
        chat_url: string | null;
        telegram_chat_id: string | null;
        bot_token: string | null;
      }>`
        select name, invite_code, chat_url, telegram_chat_id, bot_token from groups where id = ${activeId}
      `,
      sql<{ id: number; user_id: string; kind: string; label: string }>`
        select id, user_id, kind, label from directions
        where group_id = ${activeId}
        order by created_at asc
      `,
    ]);

  const meta = metaRows[0];
  const mine = memberRows.find((row) => row.user_id === userId);
  const role = mine && mine.blocked !== true ? effectiveRole(asRole(mine.role), asPlatform(mine.platform_role)) : "member";
  const curator = role === "curator";

  const goals: Goal[] = goalRows.map((row) => ({
    id: row.id,
    ownerId: row.owner_id,
    ownerName: row.owner_name,
    directionId: row.direction_id,
    title: row.title,
    deadline: dayOf(row.deadline),
    status: row.status === "done" ? "done" : "open",
    progress: num(row.progress) ?? 0,
    createdAt: isoOf(row.created_at) ?? "",
    doneAt: isoOf(row.done_at),
    comments: mapComments(commentRows, "goal", row.id),
    reactions: mapReactions(reactionRows, "goal", row.id, userId),
  }));

  const tasks: Task[] = taskRows.map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description,
    assigneeA: row.assignee_a,
    assigneeB: row.assignee_b || "",
    kind: row.task_kind === "solo" ? "solo" : "pair",
    assigneeAName: row.name_a || "Участник",
    assigneeBName: row.name_b || "Участник",
    status: row.status === "done" ? "done" : "open",
    doneAt: isoOf(row.done_at),
    createdAt: isoOf(row.created_at) ?? "",
    comments: mapComments(commentRows, "task", row.id),
    reactions: mapReactions(reactionRows, "task", row.id, userId),
  }));

  const places: Place[] = placeRows.map((row) => ({
    id: row.id,
    name: row.name,
    address: row.address,
    lat: num(row.lat),
    lng: num(row.lng),
    proposedByName: row.proposed_name || "Участник",
  }));

  const meetings: Meeting[] = meetingRows.map((row) => ({
    id: row.id,
    title: row.title,
    startsAt: isoOf(row.starts_at) ?? "",
    placeId: row.place_id,
    placeName: row.place_name,
    notes: row.notes,
    format: row.format === "online" || row.format === "mixed" ? row.format : "offline",
    joinUrl: row.join_url,
    repeat: row.repeat_rule === "weekly" || row.repeat_rule === "biweekly" ? row.repeat_rule : "once",
    hotSeats: (row.hot_seats ?? "").split(",").map((item) => item.trim()).filter(Boolean),
    seatMinutes: row.seat_minutes && row.seat_minutes > 0 ? row.seat_minutes : 15,
  }));

  const notifications: AppNotification[] = noteRows.map((row) => ({
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    createdAt: isoOf(row.created_at) ?? "",
    read: row.read_at != null,
  }));

  const members: Member[] = memberRows.map((row) => ({
    userId: row.user_id,
    displayName: row.display_name,
    role: row.blocked === true ? "member" : effectiveRole(asRole(row.role), asPlatform(row.platform_role)),
    friendCode: row.friend_code || "",
    curatorKind: asKind(row.curator_kind),
    excluded: row.excluded_at != null,
  }));

  const directions: Direction[] = directionRows.flatMap((row) => {
    if (!isDirectionKind(row.kind)) return [];
    return [{ id: row.id, userId: row.user_id, kind: row.kind, label: row.label }];
  });

  const cycle = await loadCycle(sql, activeId, userId);
  const hotIds = new Set(meetings.flatMap((meeting) => meeting.hotSeats));
  for (const person of cycle.people) {
    person.hotSeats = meetings.filter((meeting) => meeting.hotSeats.includes(person.userId)).length;
  }
  const goalDone = goals.some((goal) => goal.ownerId === userId && goal.status === "done");
  const hasGoal = goals.some((goal) => goal.ownerId === userId);
  me.helpNeed = cycle.helpNeed;
  const active: ActiveGroup = {
    id: activeId,
    name: meta?.name ?? "Группа",
    inviteCode: meta?.invite_code ?? "",
    chatUrl: meta?.chat_url ?? null,
    telegramChatId: curator ? meta?.telegram_chat_id ?? null : null,
    botOn: curator ? Boolean(meta?.bot_token) : false,
    role,
    progress: groupProgress(goals, tasks, cycle.commitScore),
    members,
    directions,
    goals,
    tasks,
    places,
    meetings,
    notifications,
    unread: num(unreadRows[0]?.c) ?? 0,
    commitments: cycle.commitments,
    weekKey: cycle.weekKey,
    remindersOn: cycle.remindersOn,
    communityName: cycle.communityName,
    logoUrl: cycle.logoUrl,
    people: cycle.people,
    wins: cycle.wins,
    books: cycle.books,
    badges: badgesFrom(cycle.badgeSource, cycle.earned, cycle.flags, hotIds, userId, goalDone, hasGoal),
    quote: cycle.quote,
    presence: cycle.presence,
    seatNotes: cycle.seatNotes,
    onboarded: cycle.onboarded,
    appearance: cycle.appearance,
    curatorKind: asKind(mine?.curator_kind),
    rating: [],
    fines: [],
    exclusions: [],
    giftFund: 0,
    myReport: null,
    hotSlots: [],
  };
  try {
    const board = await loadBoard(sql, activeId);
    active.rating = board.rows;
    active.fines = board.fines;
    active.exclusions = board.exclusions;
    active.giftFund = board.giftFund;
    const report = await sql<{ body: string }>`
      select body from reports where group_id = ${activeId} and user_id = ${userId} and week_key = ${cycle.weekKey} limit 1
    `;
    active.myReport = report[0]?.body ?? null;
    const slots = await sql<{
      id: number;
      user_id: string;
      starts_at: unknown;
      problem: string | null;
      tried: string | null;
      desired: string | null;
      status: string;
    }>`
      select id, user_id, starts_at, problem, tried, desired, status
      from hot_seat_slots where group_id = ${activeId}
      order by starts_at asc
    `;
    active.hotSlots = slots.map((slot) => ({
      id: slot.id,
      userId: slot.user_id,
      startsAt: isoOf(slot.starts_at) ?? "",
      problem: slot.problem,
      tried: slot.tried,
      desired: slot.desired,
      status: slot.status,
    }));
    await grantTimely(sql, activeId, userId, cycle.weekKey);
  } catch {
    /* rating tables appear after the additive migration */
  }

  if (cycle.remindersOn) await remindCycle(sql, activeId, userId, meetings);
  const unlocked = await rememberBadges(sql, activeId, userId, active.badges, cycle.earned);
  if (unlocked.length) {
    active.unread += unlocked.length;
    active.notifications = [...unlocked, ...active.notifications].slice(0, 30);
  }

  return { ...base, active };
}

function chatUrlOf(value: string): { url: string | null; error: string | null } {
  if (!value) return { url: null, error: null };
  if (value.startsWith("@")) {
    const name = value.slice(1).replace(/[^A-Za-z0-9_]/g, "");
    if (name.length < 4) return { url: null, error: "Проверьте имя чата" };
    return { url: `https://t.me/${name}`, error: null };
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { url: null, error: "Нужна ссылка вида https://t.me/…" };
  }
  const host = url.hostname.replace(/^www\./, "");
  if (url.protocol !== "https:" || (host !== "t.me" && host !== "telegram.me")) {
    return { url: null, error: "Нужна ссылка на t.me" };
  }
  return { url: url.toString(), error: null };
}

async function load(userId: string, hint: string, initData: string) {
  const sql = await getSql();
  const token = platformBotToken();
  const verified = token ? verifyInitData(initData, token) : { ok: false as const, error: "" };
  const telegramId = verified.ok ? verified.user.userId : "";
  const photo = verified.ok ? verified.user.photoUrl : "";
  return snapshot(sql, userId, hint, telegramId, photo);
}

export async function reloadFor(userId: string): Promise<GroupState> {
  const sql = await getSql();
  return snapshot(sql, userId, "");
}

export async function requireCurator(userId: string, groupId: string): Promise<string | null> {
  const sql = await getSql();
  const me = await memberOf(sql, groupId, userId);
  if (!me || me.role !== "curator" || me.excluded) return "Это действие куратора";
  return null;
}

export const getState = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const state = await load(context.userId, str(data.displayName, 80), raw(data.initData, 4096));
      void (async () => {
        try {
          const { getRequest } = await import("@tanstack/react-start/server");
          const request = getRequest();
          if (!request) return;
          const { ensureSavedWebhooks, requestOrigin } = await import("./bot-start");
          await ensureSavedWebhooks(requestOrigin(request));
        } catch {
          /* webhook setup must not break the circle */
        }
      })();
      return ok(state);
    }),
  );

export const createGroup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const name = str(data.name, 48);
      if (name.length < 2) return fail("Дайте группе имя — хотя бы пару букв");
      const sql = await getSql();
      const profile = await ensureProfile(sql, context.userId, str(data.displayName, 80));
      const account = await accountOf(sql, context.userId);
      if (account.blocked) return fail("Доступ ограничен");
      if (account.platformRole !== "owner" && account.platformRole !== "curator") {
        return fail("Группу создаёт только куратор. Доступ даёт главный администратор.");
      }
      const id = crypto.randomUUID();
      const invite = await freshInvite(sql);
      await sql`
        insert into groups (id, name, invite_code, curator_id) values (${id}, ${name}, ${invite}, ${context.userId})
      `;
      await sql`
        insert into members (group_id, user_id, display_name, role)
        values (${id}, ${context.userId}, ${profile.display_name}, 'curator')
      `;
      await sql`update profiles set active_group_id = ${id} where user_id = ${context.userId}`;
      await logEvent(sql, id, context.userId, "group", "Группа открыта");
      return ok(await snapshot(sql, context.userId, profile.display_name), "Группа создана. Пригласите первых участников.");
    }),
  );

export const joinGroup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const code = str(data.code, 16).toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (code.length < 6) return fail("Код слишком короткий");
      const sql = await getSql();
      const profile = await ensureProfile(sql, context.userId, str(data.displayName, 80));
      const account = await accountOf(sql, context.userId);
      if (account.blocked) return fail("Доступ ограничен");
      const groups = await sql<{ id: string }>`select id from groups where invite_code = ${code}`;
      const group = groups[0];
      if (!group) return fail("Такого кода нет. Проверьте буквы.");
      const already = await memberOf(sql, group.id, context.userId);
      if (!already) {
        await sql`
          insert into members (group_id, user_id, display_name, role)
          values (${group.id}, ${context.userId}, ${profile.display_name}, 'member')
        `;
        await logEvent(sql, group.id, context.userId, "join", "Вошёл в группу");
      }
      await sql`update profiles set active_group_id = ${group.id} where user_id = ${context.userId}`;
      return ok(await snapshot(sql, context.userId, profile.display_name));
    }),
  );

async function requireOwner(sql: Sql, userId: string) {
  const account = await accountOf(sql, userId);
  if (account.blocked || account.platformRole !== "owner") return null;
  return account;
}

export const setCuratorAccess = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const targetId = str(data.userId, 80);
      const grant = data.grant === true;
      if (!targetId) return fail("Человек не найден");
      if (targetId === context.userId) return fail("Свою роль владельца не меняют");
      const sql = await getSql();
      if (!(await requireOwner(sql, context.userId))) return fail("Только главный администратор");
      const target = await accountOf(sql, targetId);
      if (target.platformRole === "owner") return fail("Владельца не меняют");
      const exists = await sql<{ user_id: string }>`select user_id from profiles where user_id = ${targetId}`;
      if (!exists.length) return fail("Человек ещё не заходил");
      await sql`update profiles set platform_role = ${grant ? "curator" : "user"} where user_id = ${targetId}`;
      return ok(await snapshot(sql, context.userId, ""), grant ? "Куратор назначен" : "Доступ куратора снят");
    }),
  );

export const setPersonBlocked = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const targetId = str(data.userId, 80);
      const blocked = data.blocked === true;
      if (!targetId) return fail("Человек не найден");
      if (targetId === context.userId) return fail("Себя ограничить нельзя");
      const sql = await getSql();
      if (!(await requireOwner(sql, context.userId))) return fail("Только главный администратор");
      const target = await accountOf(sql, targetId);
      if (target.platformRole === "owner") return fail("Владельца не ограничивают");
      const exists = await sql<{ user_id: string }>`select user_id from profiles where user_id = ${targetId}`;
      if (!exists.length) return fail("Человек ещё не заходил");
      await sql`update profiles set blocked = ${blocked} where user_id = ${targetId}`;
      if (blocked) await sql`update profiles set active_group_id = null where user_id = ${targetId}`;
      return ok(await snapshot(sql, context.userId, ""), blocked ? "Доступ закрыт" : "Доступ снова открыт");
    }),
  );

export const ownerRemoveMember = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      const memberId = str(data.userId, 80);
      if (!groupId || !memberId) return fail("Некого убирать");
      const sql = await getSql();
      if (!(await requireOwner(sql, context.userId))) return fail("Только главный администратор");
      if (memberId === context.userId) return fail("Себя уберите из кабинета группы");
      const target = await accountOf(sql, memberId);
      if (target.platformRole === "owner") return fail("Владельца не убирают");
      await sql`delete from members where group_id = ${groupId} and user_id = ${memberId}`;
      await sql`update profiles set active_group_id = null where user_id = ${memberId} and active_group_id = ${groupId}`;
      return ok(await snapshot(sql, context.userId, ""), "Человек убран из группы");
    }),
  );

export const ownerDeleteGroup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      if (!groupId) return fail("Группа не найдена");
      const sql = await getSql();
      if (!(await requireOwner(sql, context.userId))) return fail("Только главный администратор");
      const rows = await sql<{ id: string }>`select id from groups where id = ${groupId}`;
      if (!rows.length) return fail("Группа не найдена");
      await sql`update profiles set active_group_id = null where active_group_id = ${groupId}`;
      await sql`delete from groups where id = ${groupId}`;
      return ok(await snapshot(sql, context.userId, ""), "Группа удалена");
    }),
  );

export const switchGroup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      if (!groupId) return fail("Группа не найдена");
      const sql = await getSql();
      const member = await memberOf(sql, groupId, context.userId);
      if (!member) return fail("Вас нет в этой группе");
      await sql`update profiles set active_group_id = ${groupId} where user_id = ${context.userId}`;
      return ok(await snapshot(sql, context.userId, ""));
    }),
  );

export const addByFriendCode = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      const code = str(data.code, 16).toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (!groupId || code.length < 6) return fail("Нужен ID участника");
      const sql = await getSql();
      const me = await memberOf(sql, groupId, context.userId);
      if (!me || me.role !== "curator") return fail("Приглашать может только куратор");
      const people = await sql<{ user_id: string; display_name: string }>`
        select user_id, display_name from profiles where friend_code = ${code}
      `;
      const person = people[0];
      if (!person) return fail("Человек с таким ID ещё не заходил в приложение");
      if (person.user_id === context.userId) return fail("Это вы");
      const targetAccount = await accountOf(sql, person.user_id);
      if (targetAccount.blocked) return fail("Этому человеку закрыт доступ");
      const already = await memberOf(sql, groupId, person.user_id);
      if (already) return fail("Уже в группе");
      const size = await sql<{ c: number }>`select count(*)::int as c from members where group_id = ${groupId}`;
      if ((size[0]?.c ?? 0) >= 8) return fail("В группе уже 8 человек");
      await sql`
        insert into members (group_id, user_id, display_name, role)
        values (${groupId}, ${person.user_id}, ${person.display_name}, 'member')
      `;
      await logEvent(sql, groupId, context.userId, "invite", `Добавлен участник ${person.display_name}`);
      await notifyUsers(sql, [person.user_id], groupId, "invite", "Вас добавили в группу", "Откройте Mastermind sunrise");
      return ok(await snapshot(sql, context.userId, ""), `${person.display_name} теперь в круге`);
    }),
  );

export const removeMember = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      const memberId = str(data.memberId, 80);
      if (!groupId || !memberId) return fail("Некого убирать");
      if (memberId === context.userId) return fail("Себя уберите через удаление группы");
      const sql = await getSql();
      const me = await memberOf(sql, groupId, context.userId);
      if (!me || me.role !== "curator") return fail("Только куратор управляет доступом");
      const target = await memberOf(sql, groupId, memberId);
      if (!target) return fail("Участник не найден");
      await sql`delete from members where group_id = ${groupId} and user_id = ${memberId}`;
      await sql`update profiles set active_group_id = null where user_id = ${memberId} and active_group_id = ${groupId}`;
      await logEvent(sql, groupId, context.userId, "access", `Убран участник ${target.displayName}`);
      return ok(await snapshot(sql, context.userId, ""));
    }),
  );

export const leaveGroup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      if (!groupId) return fail("Группа не найдена");
      const sql = await getSql();
      const me = await memberOf(sql, groupId, context.userId);
      if (!me) return fail("Вас уже нет в группе");
      if (me.role === "curator") return fail("Куратор не выходит — можно удалить группу");
      await sql`delete from members where group_id = ${groupId} and user_id = ${context.userId}`;
      await sql`update profiles set active_group_id = null where user_id = ${context.userId} and active_group_id = ${groupId}`;
      return ok(await snapshot(sql, context.userId, ""), "Вы вышли из группы");
    }),
  );

export const deleteGroup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      if (!groupId) return fail("Группа не найдена");
      const sql = await getSql();
      const me = await memberOf(sql, groupId, context.userId);
      if (!me || me.role !== "curator") return fail("Удалить группу может только куратор");
      const rows = await sql<{ name: string }>`select name from groups where id = ${groupId}`;
      if (str(data.confirm, 48) !== rows[0]?.name) return fail("Введите имя группы, чтобы подтвердить");
      await sql`update profiles set active_group_id = null where active_group_id = ${groupId}`;
      await sql`delete from groups where id = ${groupId}`;
      return ok(await snapshot(sql, context.userId, ""), "Группа удалена");
    }),
  );

export const setIntegrations = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      if (!groupId) return fail("Группа не найдена");
      const sql = await getSql();
      const me = await memberOf(sql, groupId, context.userId);
      if (!me || me.role !== "curator") return fail("Это настройка куратора");
      const chat = chatUrlOf(raw(data.chatUrl, 200));
      if (chat.error) return fail(chat.error);
      const chatIdRaw = raw(data.telegramChatId, 24).replace(/\s/g, "");
      if (chatIdRaw && !CHAT_ID_RE.test(chatIdRaw)) return fail("ID чата — число, обычно начинается с -100");
      const token = raw(data.botToken, 120);
      if (token && !TOKEN_RE.test(token)) return fail("Токен бота похож на ошибку. Он вида 123456:ABC…");
      if (token) {
        try {
          const res = await fetch(`https://api.telegram.org/bot${token}/getMe`, { signal: AbortSignal.timeout(3500) });
          const body = (await res.json()) as { ok?: boolean; description?: string };
          if (!body.ok) return fail(body.description || "Telegram не узнал этот токен");
        } catch {
          return fail("Не удалось проверить токен");
        }
        await sql`update groups set bot_token = ${token} where id = ${groupId}`;
        try {
          const { getRequest } = await import("@tanstack/react-start/server");
          const request = getRequest();
          if (request) {
            const { ensureWebhook, requestOrigin } = await import("./bot-start");
            await ensureWebhook(token, requestOrigin(request));
          }
        } catch {
          /* saving the token still succeeds if Telegram webhook is unreachable */
        }
      }
      if (data.clearBot === true) {
        await sql`update groups set bot_token = null where id = ${groupId}`;
      }
      await sql`
        update groups set chat_url = ${chat.url}, telegram_chat_id = ${chatIdRaw || null}
        where id = ${groupId}
      `;
      return ok(await snapshot(sql, context.userId, ""), "Настройки чата сохранены");
    }),
  );

export const testBot = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }): Promise<BotTestResult> => {
    try {
      const groupId = gid(data);
      if (!groupId) return { ok: false, error: "Группа не найдена" };
      const sql = await getSql();
      const me = await memberOf(sql, groupId, context.userId);
      if (!me || me.role !== "curator") return { ok: false, error: "Только куратор" };
      const rows = await sql<{ bot_token: string | null; telegram_chat_id: string | null }>`
        select bot_token, telegram_chat_id from groups where id = ${groupId}
      `;
      const token = rows[0]?.bot_token;
      if (!token) return { ok: false, error: "Сначала сохраните токен" };
      const res = await fetch(`https://api.telegram.org/bot${token}/getMe`, { signal: AbortSignal.timeout(3500) });
      const body = (await res.json()) as { ok?: boolean; result?: { username?: string }; description?: string };
      if (!body.ok || !body.result?.username) return { ok: false, error: body.description || "Бот не ответил" };
      if (rows[0]?.telegram_chat_id) {
        const sent = await sendToGroup(sql, groupId, "Mastermind sunrise\nБот на связи. Сюда придут задания и встречи.");
        if (sent) return { ok: false, error: sent };
      }
      return { ok: true, username: body.result.username };
    } catch (error) {
      console.error(error);
      return { ok: false, error: "Не удалось связаться с Telegram" };
    }
  });

export const setDirections = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      if (!groupId) return fail("Группа не найдена");
      const picks = parsePicks(data.picks);
      if (typeof picks === "string") return fail(picks);
      const sql = await getSql();
      const me = await memberOf(sql, groupId, context.userId);
      if (!me) return fail("Нет доступа");
      const existing = await sql<{ id: number; kind: string; label: string }>`
        select id, kind, label from directions where group_id = ${groupId} and user_id = ${context.userId}
      `;
      const nextKinds = new Set(picks.map((pick) => pick.kind));
      for (const row of existing) {
        if (!isDirectionKind(row.kind) || nextKinds.has(row.kind)) continue;
        const used = await sql<{ c: number }>`
          select count(*)::int as c from goals where group_id = ${groupId} and direction_id = ${row.id}
        `;
        if ((num(used[0]?.c) ?? 0) > 0) {
          return fail(`В «${row.label}» ещё есть цели. Уберите их или оставьте направление.`);
        }
      }
      for (const row of existing) {
        if (!isDirectionKind(row.kind) || nextKinds.has(row.kind)) continue;
        await sql`delete from directions where id = ${row.id} and user_id = ${context.userId}`;
      }
      for (const pick of picks) {
        await sql`
          insert into directions (group_id, user_id, kind, label)
          values (${groupId}, ${context.userId}, ${pick.kind}, ${pick.label})
          on conflict (group_id, user_id, kind) do update set label = excluded.label
        `;
      }
      return ok(await snapshot(sql, context.userId, ""), "Направления сохранены");
    }),
  );

function parsePicks(value: unknown): { kind: DirectionKind; label: string }[] | string {
  if (!Array.isArray(value)) return "Выберите направления";
  if (value.length < 1 || value.length > 3) return "Нужно от 1 до 3 направлений";
  const seen = new Set<string>();
  const out: { kind: DirectionKind; label: string }[] = [];
  for (const item of value) {
    const row = bag(item);
    const kind = str(row.kind, 32);
    if (!isDirectionKind(kind)) return "Неизвестное направление";
    if (seen.has(kind)) return "Направление повторяется";
    seen.add(kind);
    if (kind === "other") {
      const label = str(row.label, 40);
      if (label.length < 2) return "Напишите своё направление";
      out.push({ kind, label });
    } else {
      out.push({ kind, label: canonicalLabel(kind) });
    }
  }
  return out;
}

export const createGoal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      const title = str(data.title, 120);
      const scope = data.scope === "group" ? "group" : "personal";
      const deadline = str(data.deadline, 10);
      const directionId = int(data.directionId);
      if (!groupId) return fail("Группа не найдена");
      if (title.length < 2) return fail("Напишите цель понятнее");
      if (deadline && !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) return fail("Дата в формате ГГГГ-ММ-ДД");
      const sql = await getSql();
      const me = await memberOf(sql, groupId, context.userId);
      if (!me) return fail("Нет доступа");
      if (scope === "group" && me.role !== "curator") return fail("Общую цель ставит куратор");
      let direction: number | null = null;
      if (scope === "personal") {
        if (directionId == null) return fail("Сначала выберите направление");
        const dirs = await sql<{ id: number }>`
          select id from directions
          where id = ${directionId} and group_id = ${groupId} and user_id = ${context.userId}
        `;
        if (!dirs.length) return fail("Это не ваше направление");
        direction = directionId;
      }
      const owner = scope === "group" ? null : context.userId;
      await sql`
        insert into goals (group_id, owner_id, title, deadline, created_by, direction_id)
        values (${groupId}, ${owner}, ${title}, ${deadline || null}, ${context.userId}, ${direction})
      `;
      await logEvent(sql, groupId, context.userId, "goal", `Новая цель: ${title}`);
      return ok(await snapshot(sql, context.userId, ""));
    }),
  );

export const setGoalProgress = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      const goalId = int(data.goalId);
      const progress = int(data.progress);
      if (!groupId || goalId == null || progress == null || progress < 0 || progress > 100) {
        return fail("Не получилось обновить прогресс");
      }
      const sql = await getSql();
      const me = await memberOf(sql, groupId, context.userId);
      if (!me) return fail("Нет доступа");
      const rows = await sql<{ title: string; owner_id: string | null; status: string }>`
        select title, owner_id, status from goals where id = ${goalId} and group_id = ${groupId}
      `;
      const goal = rows[0];
      if (!goal) return fail("Цель не найдена");
      const allowed = goal.owner_id == null || goal.owner_id === context.userId || me.role === "curator";
      if (!allowed) return fail("Эту цель отмечает её хозяин");
      const done = progress >= 100;
      await sql`
        update goals
        set progress = ${progress},
            status = ${done ? "done" : "open"},
            done_at = ${done ? new Date().toISOString() : null}
        where id = ${goalId} and group_id = ${groupId}
      `;
      await logEvent(
        sql,
        groupId,
        context.userId,
        "goal",
        done ? `Цель закрыта: ${goal.title}` : `Прогресс «${goal.title}» — ${progress}%`,
      );
      let notice: string | null = null;
      if (done && goal.status !== "done") {
        const others = await sql<{ user_id: string }>`
          select user_id from members where group_id = ${groupId} and user_id <> ${context.userId}
        `;
        await notifyUsers(
          sql,
          others.map((row) => row.user_id),
          groupId,
          "goal_done",
          "Цель закрыта",
          goal.title,
        );
        const botError = await sendToGroup(sql, groupId, `Mastermind sunrise\nЦель закрыта: ${goal.title}`);
        notice = botError ? `Цель закрыта. В чат не ушло: ${botError}` : "Цель закрыта. Ёлка это уже видит.";
      }
      return ok(await snapshot(sql, context.userId, ""), notice);
    }),
  );

export const deleteGoal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      const goalId = int(data.goalId);
      if (!groupId || goalId == null) return fail("Цель не найдена");
      const sql = await getSql();
      const me = await memberOf(sql, groupId, context.userId);
      if (!me) return fail("Нет доступа");
      const rows = await sql<{ owner_id: string | null }>`
        select owner_id from goals where id = ${goalId} and group_id = ${groupId}
      `;
      const goal = rows[0];
      if (!goal) return fail("Цель не найдена");
      const allowed = me.role === "curator" || goal.owner_id === context.userId;
      if (!allowed) return fail("Удалить может хозяин цели или куратор");
      await sql`delete from comments where group_id = ${groupId} and target_type = 'goal' and target_id = ${goalId}`;
      await sql`delete from reactions where group_id = ${groupId} and target_type = 'goal' and target_id = ${goalId}`;
      await sql`delete from goals where id = ${goalId} and group_id = ${groupId}`;
      return ok(await snapshot(sql, context.userId, ""));
    }),
  );

export const createTask = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      const title = str(data.title, 140);
      const description = str(data.description, 500);
      const a = str(data.assigneeA, 80);
      const b = str(data.assigneeB, 80);
      if (!groupId) return fail("Группа не найдена");
      const solo = data.kind === "solo";
      if (title.length < 2) return fail(solo ? "Напишите, что сделать" : "Напишите, что сделать паре");
      if (!a || (!solo && (!b || a === b))) return fail(solo ? "Нужен участник" : "Нужны два разных участника");
      const sql = await getSql();
      const me = await memberOf(sql, groupId, context.userId);
      if (!me || !canOnline(me)) return fail("Задания назначает онлайн-куратор");
      const people = await sql<{ user_id: string }>`select user_id from members where group_id = ${groupId}`;
      const ids = new Set(people.map((row) => row.user_id));
      if (!ids.has(a) || (!solo && !ids.has(b))) return fail("Участники должны быть в группе");
      await sql`
        insert into tasks (group_id, title, description, assignee_a, assignee_b, task_kind, created_by)
        values (${groupId}, ${title}, ${description || null}, ${a}, ${solo ? null : b}, ${solo ? "solo" : "pair"}, ${context.userId})
      `;
      await logEvent(sql, groupId, context.userId, "task", `Новое задание: ${title}`);
      await notifyUsers(sql, [a, b].filter((id) => id && id !== context.userId), groupId, "task", solo ? "Новое задание" : "Новое парное задание", title);
      const botError = await sendToGroup(sql, groupId, `Mastermind sunrise\nНовое парное задание: ${title}`);
      const notice = botError ? `Задание создано. В чат не ушло: ${botError}` : "Задание у пары";
      return ok(await snapshot(sql, context.userId, ""), notice);
    }),
  );

export const setTaskDone = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      const taskId = int(data.taskId);
      const done = data.done === true;
      if (!groupId || taskId == null) return fail("Задание не найдено");
      const sql = await getSql();
      const me = await memberOf(sql, groupId, context.userId);
      if (!me) return fail("Нет доступа");
      const rows = await sql<{ title: string; assignee_a: string; assignee_b: string | null; status: string; task_kind: string | null }>`
        select title, assignee_a, assignee_b, status, task_kind from tasks where id = ${taskId} and group_id = ${groupId}
      `;
      const task = rows[0];
      if (!task) return fail("Задание не найдено");
      const allowed =
        me.role === "curator" || task.assignee_a === context.userId || task.assignee_b === context.userId;
      if (!allowed) return fail("Отметить могут пара или куратор");
      await sql`
        update tasks set status = ${done ? "done" : "open"}, done_at = ${done ? new Date().toISOString() : null}
        where id = ${taskId} and group_id = ${groupId}
      `;
      if (done && task.status !== "done") {
        await awardTask(sql, groupId, taskId, task.assignee_a, task.task_kind === "solo" ? "solo" : "pair", context.userId);
      }
      if (!done && task.status === "done") await voidTaskAward(sql, groupId, taskId);
      await logEvent(sql, groupId, context.userId, "task", done ? `Задание выполнено: ${task.title}` : `Задание снова открыто: ${task.title}`);
      let notice: string | null = null;
      if (done && task.status !== "done") {
        const botError = await sendToGroup(sql, groupId, `Mastermind sunrise\nЗадание выполнено: ${task.title}`);
        notice = botError ? `Отметили. В чат не ушло: ${botError}` : "Пара закрыла задание";
      }
      return ok(await snapshot(sql, context.userId, ""), notice);
    }),
  );

export const deleteTask = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      const taskId = int(data.taskId);
      if (!groupId || taskId == null) return fail("Задание не найдено");
      const sql = await getSql();
      const me = await memberOf(sql, groupId, context.userId);
      if (!me || me.role !== "curator") return fail("Удаляет куратор");
      await sql`delete from comments where group_id = ${groupId} and target_type = 'task' and target_id = ${taskId}`;
      await sql`delete from reactions where group_id = ${groupId} and target_type = 'task' and target_id = ${taskId}`;
      await sql`delete from tasks where id = ${taskId} and group_id = ${groupId}`;
      return ok(await snapshot(sql, context.userId, ""));
    }),
  );

export const addComment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      const targetId = int(data.targetId);
      const targetType = data.targetType === "task" ? "task" : data.targetType === "goal" ? "goal" : "";
      const body = str(data.body, 240);
      if (!groupId || !targetType || targetId == null) return fail("Некуда писать");
      if (body.length < 1) return fail("Пустой отклик не нужен");
      const sql = await getSql();
      const me = await memberOf(sql, groupId, context.userId);
      if (!me) return fail("Нет доступа");
      const countRows = await sql<{ c: number }>`
        select count(*)::int as c from comments
        where group_id = ${groupId} and target_type = ${targetType} and target_id = ${targetId} and user_id = ${context.userId}
      `;
      if ((num(countRows[0]?.c) ?? 0) >= 5) return fail("Пять откликов — дальше лучше в чат группы");
      const table = targetType === "goal" ? "goals" : "tasks";
      const exists = await sql.query<{ id: number }>(`select id from ${table} where id = $1 and group_id = $2`, [
        targetId,
        groupId,
      ]);
      if (!exists.length) return fail("Уже не найти, куда отвечать");
      await sql`
        insert into comments (group_id, target_type, target_id, user_id, body)
        values (${groupId}, ${targetType}, ${targetId}, ${context.userId}, ${body})
      `;
      await logEvent(sql, groupId, context.userId, "comment", `Комментарий: ${body}`);
      return ok(await snapshot(sql, context.userId, ""));
    }),
  );

export const toggleReaction = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      const targetId = int(data.targetId);
      const targetType = data.targetType === "task" ? "task" : data.targetType === "goal" ? "goal" : "";
      const kind = str(data.kind, 20);
      if (!groupId || !targetType || targetId == null || !KINDS.includes(kind as ReactionKind)) {
        return fail("Реакция не засчиталась");
      }
      const sql = await getSql();
      const me = await memberOf(sql, groupId, context.userId);
      if (!me) return fail("Нет доступа");
      const existing = await sql<{ id: number }>`
        select id from reactions
        where target_type = ${targetType} and target_id = ${targetId} and user_id = ${context.userId} and kind = ${kind}
      `;
      if (existing[0]) {
        await sql`delete from reactions where id = ${existing[0].id} and user_id = ${context.userId}`;
      } else {
        await sql`
          insert into reactions (group_id, target_type, target_id, user_id, kind)
          values (${groupId}, ${targetType}, ${targetId}, ${context.userId}, ${kind})
        `;
      }
      return ok(await snapshot(sql, context.userId, ""));
    }),
  );

export const createPlace = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      const name = str(data.name, 80);
      const address = str(data.address, 160);
      const lat = data.lat == null || data.lat === "" ? null : num(data.lat);
      const lng = data.lng == null || data.lng === "" ? null : num(data.lng);
      if (!groupId) return fail("Группа не найдена");
      if (name.length < 2) return fail("Как называется место?");
      if ((lat == null) !== (lng == null)) return fail("Нужны и широта, и долгота — или оставьте обе пустыми");
      if (lat != null && (lat < -90 || lat > 90 || lng == null || lng < -180 || lng > 180)) {
        return fail("Координаты выглядят неверно");
      }
      const sql = await getSql();
      const me = await memberOf(sql, groupId, context.userId);
      if (!me) return fail("Нет доступа");
      await sql`
        insert into places (group_id, name, address, lat, lng, proposed_by)
        values (${groupId}, ${name}, ${address || null}, ${lat}, ${lng}, ${context.userId})
      `;
      await logEvent(sql, groupId, context.userId, "place", `Новое место: ${name}`);
      return ok(await snapshot(sql, context.userId, ""));
    }),
  );

export const deletePlace = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      const placeId = int(data.placeId);
      if (!groupId || placeId == null) return fail("Место не найдено");
      const sql = await getSql();
      const me = await memberOf(sql, groupId, context.userId);
      if (!me || me.role !== "curator") return fail("Места убирает куратор");
      await sql`update meetings set place_id = null where group_id = ${groupId} and place_id = ${placeId}`;
      await sql`delete from places where id = ${placeId} and group_id = ${groupId}`;
      return ok(await snapshot(sql, context.userId, ""));
    }),
  );

export const createMeeting = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      const title = str(data.title, 80);
      const starts = raw(data.startsAt, 40);
      const placeId = data.placeId == null || data.placeId === "" ? null : int(data.placeId);
      const notes = str(data.notes, 300);
      if (!groupId) return fail("Группа не найдена");
      if (title.length < 2) return fail("Как назовём встречу?");
      const when = new Date(starts);
      if (Number.isNaN(when.getTime())) return fail("Укажите дату и время");
      const sql = await getSql();
      const me = await memberOf(sql, groupId, context.userId);
      if (!me || !canMeetings(me)) return fail("Встречи ставит офлайн-куратор");
      const format = data.format === "online" || data.format === "mixed" ? data.format : "offline";
      const repeat = data.repeat === "weekly" || data.repeat === "biweekly" ? data.repeat : "once";
      const joinUrl = str(data.joinUrl, 300);
      const seatMinutes = int(data.seatMinutes) ?? 15;
      const hotSeats = Array.isArray(data.hotSeats) ? data.hotSeats.filter((item) => typeof item === "string").slice(0, 4).join(",") : "";
      if (placeId != null) {
        const places = await sql<{ id: number }>`select id from places where id = ${placeId} and group_id = ${groupId}`;
        if (!places.length) return fail("Это место не из списка группы");
      }
      const copies = repeat === "biweekly" ? 3 : 1;
      const step = repeat === "biweekly" ? 14 : 7;
      const series = repeat === "weekly" ? sevenSundays(when) : null;
      for (let index = 0; index < (series ? series.length : copies); index += 1) {
        const at = series ? series[index]! : new Date(when.getTime() + index * step * 86400000);
        if (index > 0 && repeat === "once") break;
        await sql`
          insert into meetings (group_id, title, starts_at, place_id, notes, created_by, format, join_url, repeat_rule, hot_seats, seat_minutes)
          values (${groupId}, ${title}, ${at.toISOString()}, ${placeId}, ${notes || null}, ${context.userId}, ${format}, ${joinUrl || null}, ${repeat}, ${hotSeats || null}, ${seatMinutes})
        `;
      }
      await logEvent(sql, groupId, context.userId, "meeting", `Встреча: ${title}`);
      const others = await sql<{ user_id: string }>`
        select user_id from members where group_id = ${groupId} and user_id <> ${context.userId}
      `;
      await notifyUsers(sql, others.map((row) => row.user_id), groupId, "meeting", "Новая встреча", title);
      const botError = await sendToGroup(sql, groupId, `Mastermind sunrise\nВстреча: ${title}`);
      const notice = botError ? `Встреча стоит. В чат не ушло: ${botError}` : "Встреча в календаре";
      return ok(await snapshot(sql, context.userId, ""), notice);
    }),
  );

export const deleteMeeting = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      const meetingId = int(data.meetingId);
      if (!groupId || meetingId == null) return fail("Встреча не найдена");
      const sql = await getSql();
      const me = await memberOf(sql, groupId, context.userId);
      if (!me || me.role !== "curator") return fail("Снимает куратор");
      await sql`delete from meetings where id = ${meetingId} and group_id = ${groupId}`;
      return ok(await snapshot(sql, context.userId, ""));
    }),
  );

export const markNotificationsRead = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      if (!groupId) return fail("Группа не найдена");
      const sql = await getSql();
      const me = await memberOf(sql, groupId, context.userId);
      if (!me) return fail("Нет доступа");
      await sql`
        update notifications set read_at = now()
        where user_id = ${context.userId} and group_id = ${groupId} and read_at is null
      `;
      return ok(await snapshot(sql, context.userId, ""));
    }),
  );

export const createCommitment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      const body = str(data.body, 180);
      const goalId = data.goalId == null || data.goalId === "" ? null : int(data.goalId);
      if (!groupId) return fail("Группа не найдена");
      if (body.length < 2) return fail("Напишите, что берёте на неделю");
      const sql = await getSql();
      const me = await memberOf(sql, groupId, context.userId);
      if (!me || me.excluded) return fail(me?.excluded ? "Вы исключены из мастермайнда" : "Нет доступа");
      const key = data.week === "next" ? weekKey(new Date(), 1) : weekKey();
      const count = await sql<{ c: number }>`
        select count(*)::int as c from commitments
        where group_id = ${groupId} and user_id = ${context.userId} and week_key = ${key}
      `;
      if ((count[0]?.c ?? 0) >= 3) return fail("На неделю хватит трёх обязательств");
      await sql`
        insert into commitments (group_id, user_id, week_key, body, goal_id)
        values (${groupId}, ${context.userId}, ${key}, ${body}, ${goalId})
      `;
      await logEvent(sql, groupId, context.userId, "commitment", `Обязательство: ${body}`);
      return ok(await snapshot(sql, context.userId, ""), data.week === "next" ? "На следующую неделю" : "Обязательство на эту неделю");
    }),
  );

export const setCommitment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      const id = int(data.commitmentId);
      const status = data.status === "done" || data.status === "missed" || data.status === "open" ? data.status : null;
      const why = str(data.why, 180);
      if (!groupId || id == null || !status) return fail("Обязательство не найдено");
      if (status === "missed" && why.length < 2) return fail("Коротко напишите, почему не вышло");
      const sql = await getSql();
      const me = await memberOf(sql, groupId, context.userId);
      if (!me) return fail("Нет доступа");
      const rows = await sql<{ user_id: string }>`
        select user_id from commitments where id = ${id} and group_id = ${groupId}
      `;
      if (!rows[0] || (rows[0].user_id !== context.userId && me.role !== "curator")) return fail("Это чужое обязательство");
      await sql`
        update commitments set status = ${status}, why = ${why || null}
        where id = ${id} and group_id = ${groupId}
      `;
      return ok(await snapshot(sql, context.userId, ""), status === "done" ? "Отмечено. Ёлка это видит." : "Сохранили");
    }),
  );

export const setPresence = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      const meetingId = int(data.meetingId);
      const personId = str(data.userId, 80) || context.userId;
      const present = data.present !== false;
      if (!groupId || meetingId == null) return fail("Встреча не найдена");
      const sql = await getSql();
      const me = await memberOf(sql, groupId, context.userId);
      if (!me) return fail("Нет доступа");
      if (personId !== context.userId && me.role !== "curator") return fail("Чужое присутствие отмечает куратор");
      await sql`
        insert into presence (meeting_id, user_id, present) values (${meetingId}, ${personId}, ${present})
        on conflict (meeting_id, user_id) do update set present = ${present}
      `;
      return ok(await snapshot(sql, context.userId, ""));
    }),
  );

export const addSeatNote = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      const meetingId = int(data.meetingId);
      const personId = str(data.userId, 80);
      const body = str(data.body, 400);
      if (!groupId || meetingId == null || !personId) return fail("Некого записать");
      if (body.length < 2) return fail("Напишите совет или заметку");
      const sql = await getSql();
      const me = await memberOf(sql, groupId, context.userId);
      if (!me) return fail("Нет доступа");
      await sql`
        insert into seat_notes (meeting_id, user_id, author_id, body)
        values (${meetingId}, ${personId}, ${context.userId}, ${body})
      `;
      return ok(await snapshot(sql, context.userId, ""), "Заметка сохранится в профиле");
    }),
  );

export const setHotSeats = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      const meetingId = int(data.meetingId);
      const seats = Array.isArray(data.userIds) ? data.userIds.filter((item) => typeof item === "string").slice(0, 2) : [];
      const minutes = int(data.seatMinutes);
      if (!groupId || meetingId == null) return fail("Встреча не найдена");
      const sql = await getSql();
      const me = await memberOf(sql, groupId, context.userId);
      if (!me || !canOnline(me)) return fail("Горячий стул ставит онлайн-куратор");
      await sql`
        update meetings set hot_seats = ${seats.join(",")}, seat_minutes = ${minutes && minutes > 0 ? minutes : 15}
        where id = ${meetingId} and group_id = ${groupId}
      `;
      return ok(await snapshot(sql, context.userId, ""), "Горячий стул назначен");
    }),
  );

export const saveAppearance = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const theme = data.theme === "dark" || data.theme === "auto" ? data.theme : "light";
      const accent = ["pine", "blue", "wine", "graphite", "gold", "violet"].includes(String(data.accent)) ? String(data.accent) : "pine";
      const paper = data.paper === "white" || data.paper === "gray" ? data.paper : "cream";
      const textSize = data.textSize === "large" ? "large" : "normal";
      const sql = await getSql();
      await sql`
        update profiles set theme = ${theme}, accent = ${accent}, paper = ${paper}, text_size = ${textSize}
        where user_id = ${context.userId}
      `;
      return ok(await snapshot(sql, context.userId, ""), "Оформление сохранено");
    }),
  );

export const setHelpNeed = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const text = str(data.body, 180);
      const sql = await getSql();
      await sql`update profiles set help_need = ${text || null} where user_id = ${context.userId}`;
      return ok(await snapshot(sql, context.userId, ""), "Круг увидит, с чем помочь");
    }),
  );

export const markBook = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const bookId = str(data.bookId, 40);
      const status = data.status === "read" || data.status === "want" ? data.status : "none";
      if (!bookId) return fail("Книга не найдена");
      const sql = await getSql();
      if (status === "none") {
        await sql`delete from book_marks where user_id = ${context.userId} and book_id = ${bookId}`;
      } else {
        await sql`
          insert into book_marks (user_id, book_id, status) values (${context.userId}, ${bookId}, ${status})
          on conflict (user_id, book_id) do update set status = ${status}
        `;
      }
      return ok(await snapshot(sql, context.userId, ""));
    }),
  );

export const addWin = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      const body = str(data.body, 280);
      if (!groupId) return fail("Группа не найдена");
      if (body.length < 2) return fail("Напишите, что получилось");
      const sql = await getSql();
      const me = await memberOf(sql, groupId, context.userId);
      if (!me) return fail("Нет доступа");
      await sql`insert into wins (group_id, user_id, body) values (${groupId}, ${context.userId}, ${body})`;
      return ok(await snapshot(sql, context.userId, ""), "Победа на стене круга");
    }),
  );

export const reactWin = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      const winId = int(data.winId);
      if (!groupId || winId == null) return fail("Запись не найдена");
      const sql = await getSql();
      const me = await memberOf(sql, groupId, context.userId);
      if (!me) return fail("Нет доступа");
      const existing = await sql<{ user_id: string }>`
        select user_id from win_reactions where win_id = ${winId} and user_id = ${context.userId}
      `;
      if (existing.length) {
        await sql`delete from win_reactions where win_id = ${winId} and user_id = ${context.userId}`;
      } else {
        await sql`insert into win_reactions (win_id, user_id) values (${winId}, ${context.userId})`;
      }
      return ok(await snapshot(sql, context.userId, ""));
    }),
  );

export const addCustomBadge = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      const title = str(data.title, 40);
      const hint = str(data.hint, 120);
      const condition = str(data.condition, 40);
      if (!groupId || title.length < 2) return fail("Дайте достижению имя");
      const sql = await getSql();
      const account = await accountOf(sql, context.userId);
      const me = await memberOf(sql, groupId, context.userId);
      if (account.platformRole !== "owner" && me?.role !== "curator") return fail("Достижения добавляет владелец или куратор");
      const id = `custom-${Date.now()}`;
      await sql`
        insert into badge_defs (id, group_id, title, hint, condition_key)
        values (${id}, ${groupId}, ${title}, ${hint || "Особое достижение круга"}, ${condition || "first_done"})
      `;
      return ok(await snapshot(sql, context.userId, ""), "Достижение на полке");
    }),
  );

export const setCommunity = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      const name = str(data.name, 48);
      const logo = str(data.logoUrl, 300);
      if (!groupId) return fail("Группа не найдена");
      const sql = await getSql();
      const account = await accountOf(sql, context.userId);
      const me = await memberOf(sql, groupId, context.userId);
      if (account.platformRole !== "owner" && me?.role !== "curator") return fail("Название задаёт владелец или куратор");
      await sql`
        update groups set community_name = ${name || null}, logo_url = ${logo || null}
        where id = ${groupId}
      `;
      return ok(await snapshot(sql, context.userId, ""), "Название круга обновлено");
    }),
  );

export const finishOnboarding = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context }) =>
    wrap(async () => {
      const sql = await getSql();
      await sql`update profiles set onboarded = true where user_id = ${context.userId}`;
      return ok(await snapshot(sql, context.userId, ""));
    }),
  );

export const logBreath = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const id = str(data.meditationId, 40) || "box";
      const sql = await getSql();
      await sql`insert into breath_log (user_id, meditation_id) values (${context.userId}, ${id})`;
      return ok(await snapshot(sql, context.userId, ""), "Практика засчитана");
    }),
  );

export const setReminders = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const groupId = gid(data);
      if (!groupId) return fail("Группа не найдена");
      const sql = await getSql();
      const me = await memberOf(sql, groupId, context.userId);
      if (!me || me.role !== "curator") return fail("Напоминания включает куратор");
      await sql`update groups set reminders_on = ${data.enabled !== false} where id = ${groupId}`;
      return ok(await snapshot(sql, context.userId, ""), data.enabled === false ? "Напоминания выключены" : "Напоминания включены");
    }),
  );

const BOOK_CATEGORIES = new Set(["mind", "money", "habits", "relations", "health"]);

export const saveBook = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }) =>
    wrap(async () => {
      const title = str(data.title, 80);
      const author = str(data.author, 80);
      const about = str(data.about, 160);
      const category = BOOK_CATEGORIES.has(String(data.category)) ? String(data.category) : "mind";
      if (title.length < 2 || author.length < 2) return fail("Нужны название и автор");
      const sql = await getSql();
      const account = await accountOf(sql, context.userId);
      if (account.platformRole !== "owner") return fail("Список книг правит владелец");
      const id = `b${Date.now().toString(36)}`;
      await sql`
        insert into books (id, title, author, about, category)
        values (${id}, ${title}, ${author}, ${about || "Книга круга."}, ${category})
      `;
      return ok(await snapshot(sql, context.userId, ""), "Книга в комнате мотивации");
    }),
  );

export const getMemberLog = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => bag(input))
  .handler(async ({ context, data }): Promise<MemberLogResult> => {
    try {
      const groupId = gid(data);
      const memberId = str(data.memberId, 80);
      if (!groupId || !memberId) return { ok: false, error: "Не найден" };
      const sql = await getSql();
      const me = await memberOf(sql, groupId, context.userId);
      if (!me || me.role !== "curator") return { ok: false, error: "Только куратор видит ход участника" };
      const target = await memberOf(sql, groupId, memberId);
      if (!target) return { ok: false, error: "Участник не найден" };
      const rows = await sql<{ summary: string; created_at: unknown }>`
        select summary, created_at from events
        where group_id = ${groupId} and user_id = ${memberId}
        order by created_at desc
        limit 40
      `;
      return {
        ok: true,
        events: rows.map((row) => ({ summary: row.summary, at: isoOf(row.created_at) ?? "" })),
      };
    } catch (error) {
      console.error(error);
      return { ok: false, error: "Не удалось открыть ход" };
    }
  });
