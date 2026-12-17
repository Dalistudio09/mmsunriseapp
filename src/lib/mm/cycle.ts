import type { Sql } from "@/lib/db";
import { weekKey } from "./time";

export { weekKey };
import type {
  Appearance,
  BadgeCard,
  BookCard,
  Commitment,
  PersonCard,
  SeatNote,
  WinPost,
} from "./types";

const FALLBACK_QUOTE = { body: "Одна ясная цель на неделю лучше десяти туманных.", author: "Круг" };

export async function loadCycle(sql: Sql, groupId: string, userId: string) {
  const week = weekKey();
  const [commitRows, markRows, bookRows, winRows, reactRows, badgeRows, earnedRows, peopleRows, presenceRows, noteRows, quoteRows, groupRows, lookRows, breathRows] =
    await Promise.all([
      sql<{
        id: number;
        user_id: string;
        author_name: string | null;
        week_key: string;
        body: string;
        status: string;
        why: string | null;
        goal_id: number | null;
        meeting_id: number | null;
      }>`
        select c.id, c.user_id, p.display_name as author_name, c.week_key, c.body, c.status, c.why, c.goal_id, c.meeting_id
        from commitments c
        left join profiles p on p.user_id = c.user_id
        where c.group_id = ${groupId}
        order by c.created_at asc
      `,
      sql<{ book_id: string; status: string }>`
        select book_id, status from book_marks where user_id = ${userId}
      `,
      sql<{ id: string; title: string; author: string; about: string; category: string }>`
        select id, title, author, about, category from books order by title asc
      `,
      sql<{ id: number; user_id: string; author_name: string | null; body: string; created_at: unknown }>`
        select w.id, w.user_id, p.display_name as author_name, w.body, w.created_at
        from wins w
        left join profiles p on p.user_id = w.user_id
        where w.group_id = ${groupId}
        order by w.created_at desc
        limit 30
      `,
      sql<{ win_id: number; user_id: string }>`
        select r.win_id, r.user_id
        from win_reactions r
        join wins w on w.id = r.win_id
        where w.group_id = ${groupId}
      `,
      sql<{ id: string; group_id: string | null; title: string; hint: string; condition_key: string }>`
        select id, group_id, title, hint, condition_key from badge_defs
        where group_id is null or group_id = ${groupId}
      `,
      sql<{ badge_id: string }>`
        select badge_id from badge_earned where user_id = ${userId} and group_id = ${groupId}
      `,
      sql<{ user_id: string; photo_url: string | null; help_need: string | null }>`
        select p.user_id, p.photo_url, p.help_need
        from members m
        join profiles p on p.user_id = m.user_id
        where m.group_id = ${groupId}
      `,
      sql<{ meeting_id: number; user_id: string }>`
        select pr.meeting_id, pr.user_id
        from presence pr
        join meetings mt on mt.id = pr.meeting_id
        where mt.group_id = ${groupId} and pr.present = true
      `,
      sql<{ id: number; meeting_id: number; user_id: string; author_id: string; author_name: string | null; body: string }>`
        select n.id, n.meeting_id, n.user_id, n.author_id, p.display_name as author_name, n.body
        from seat_notes n
        left join profiles p on p.user_id = n.author_id
        join meetings mt on mt.id = n.meeting_id
        where mt.group_id = ${groupId}
        order by n.created_at asc
      `,
      sql<{ body: string; author: string; id: number }>`
        select id, body, author from quotes order by id asc
      `,
      sql<{ reminders_on: boolean | null; community_name: string | null; logo_url: string | null }>`
        select reminders_on, community_name, logo_url from groups where id = ${groupId}
      `,
      sql<{ onboarded: boolean | null; theme: string | null; accent: string | null; paper: string | null; text_size: string | null; help_need: string | null }>`
        select onboarded, theme, accent, paper, text_size, help_need from profiles where user_id = ${userId}
      `,
      sql<{ c: number }>`
        select count(*)::int as c from breath_log where user_id = ${userId}
      `,
    ]);

  const commitments: Commitment[] = commitRows.map((row) => ({
    id: row.id,
    userId: row.user_id,
    authorName: row.author_name || "Участник",
    weekKey: row.week_key,
    body: row.body,
    status: row.status === "done" || row.status === "missed" ? row.status : "open",
    why: row.why,
    goalId: row.goal_id,
    meetingId: row.meeting_id,
  }));

  const marks = new Map(markRows.map((row) => [row.book_id, row.status]));
  const books: BookCard[] = bookRows.map((row) => {
    const mark = marks.get(row.id);
    const status: BookCard["status"] = mark === "read" || mark === "want" ? mark : "none";
    return {
      id: row.id,
      title: row.title,
      author: row.author,
      about: row.about,
      category: row.category,
      status,
    };
  });

  const wins: WinPost[] = winRows.map((row) => {
    const reactions = reactRows.filter((item) => item.win_id === row.id);
    return {
      id: row.id,
      userId: row.user_id,
      authorName: row.author_name || "Участник",
      body: row.body,
      createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at ?? ""),
      reactions: reactions.length,
      mine: reactions.some((item) => item.user_id === userId),
    };
  });

  const earned = new Set(earnedRows.map((row) => row.badge_id));
  const doneCommits = commitments.filter((item) => item.userId === userId && item.status === "done").length;
  const weekMine = commitments.filter((item) => item.userId === userId && item.weekKey === week);
  const clean = weekMine.length > 0 && weekMine.every((item) => item.status === "done");
  const meetingsAttended = presenceRows.filter((row) => row.user_id === userId).length;
  const streakRows = await sql<{ id: number; user_id: string | null }>`
    select mt.id, pr.user_id
    from meetings mt
    left join presence pr on pr.meeting_id = mt.id and pr.user_id = ${userId} and pr.present = true
    where mt.group_id = ${groupId} and mt.starts_at <= now()
    order by mt.starts_at asc, mt.id asc
  `;
  let streak = 0;
  let bestStreak = 0;
  for (const row of streakRows) {
    if (row.user_id) {
      streak += 1;
      if (streak > bestStreak) bestStreak = streak;
    } else {
      streak = 0;
    }
  }
  const hotSeats = 0;
  const mentor = noteRows.some((row) => row.author_id === userId && row.user_id !== userId);
  const booksRead = books.filter((book) => book.status === "read").length;
  const breaths = breathRows[0]?.c ?? 0;

  const flags: Record<string, boolean> = {
    first_goal: false,
    first_done: doneCommits > 0,
    clean_week: clean,
    five_meetings: bestStreak >= 5,
    ten_done: doneCommits >= 10,
    hot_seat: hotSeats > 0,
    mentor,
    goal_done: false,
    bookworm: booksRead >= 3,
    breath: breaths >= 10,
  };

  const people: PersonCard[] = peopleRows.map((row) => ({
    userId: row.user_id,
    photoUrl: row.photo_url,
    helpNeed: row.help_need,
    commitmentsDone: commitments.filter((item) => item.userId === row.user_id && item.status === "done").length,
    meetingsAttended: presenceRows.filter((item) => item.user_id === row.user_id).length,
    hotSeats: 0,
  }));

  const seatNotes: SeatNote[] = noteRows.map((row) => ({
    id: row.id,
    meetingId: row.meeting_id,
    userId: row.user_id,
    authorId: row.author_id,
    authorName: row.author_name || "Участник",
    body: row.body,
  }));

  const day = Math.floor(Date.now() / 86_400_000);
  const quote: { body: string; author: string } = quoteRows.length
    ? { body: quoteRows[day % quoteRows.length]!.body, author: quoteRows[day % quoteRows.length]!.author }
    : FALLBACK_QUOTE;

  const look = lookRows[0];
  const appearance: Appearance = {
    theme: look?.theme === "dark" || look?.theme === "auto" ? look.theme : "light",
    accent: (["pine", "blue", "wine", "graphite", "gold", "violet"] as const).includes(look?.accent as Appearance["accent"])
      ? (look?.accent as Appearance["accent"])
      : "pine",
    paper: look?.paper === "white" || look?.paper === "gray" ? look.paper : "cream",
    textSize: look?.text_size === "large" ? "large" : "normal",
  };

  const group = groupRows[0];
  const doneCount = commitments.filter((item) => item.status === "done").length;
  const commitScore = commitments.length ? Math.round((doneCount / commitments.length) * 100) : null;

  return {
    commitments,
    weekKey: week,
    remindersOn: group?.reminders_on !== false,
    communityName: group?.community_name ?? null,
    logoUrl: group?.logo_url ?? null,
    people,
    wins,
    books,
    quote,
    presence: presenceRows.map((row) => ({ meetingId: row.meeting_id, userId: row.user_id })),
    seatNotes,
    onboarded: look?.onboarded === true,
    appearance,
    helpNeed: look?.help_need ?? null,
    commitScore,
    badgeSource: badgeRows,
    earned,
    flags,
  };
}

export function badgesFrom(
  rows: { id: string; group_id: string | null; title: string; hint: string; condition_key: string }[],
  earned: Set<string>,
  flags: Record<string, boolean>,
  hotSeatIds: Set<string>,
  userId: string,
  goalDone: boolean,
  hasGoal: boolean,
): BadgeCard[] {
  const flagsReady: Record<string, boolean> = {
    ...flags,
    first_goal: hasGoal,
    goal_done: goalDone,
    hot_seat: hotSeatIds.has(userId) || flags.hot_seat === true,
  };
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    hint: row.hint,
    custom: Boolean(row.group_id),
    earned: earned.has(row.id) || flagsReady[row.condition_key] === true,
  }));
}
