import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import {
  addByFriendCode,
  addComment,
  addCustomBadge,
  addSeatNote,
  addWin,
  createCommitment,
  createGoal,
  createGroup,
  createMeeting,
  createPlace,
  createTask,
  deleteGoal,
  deleteGroup,
  deleteMeeting,
  deletePlace,
  deleteTask,
  finishOnboarding,
  getState,
  joinGroup,
  leaveGroup,
  logBreath,
  markBook,
  markNotificationsRead,
  ownerDeleteGroup,
  ownerRemoveMember,
  reactWin,
  removeMember,
  saveAppearance,
  saveBook,
  setCommitment,
  setCommunity,
  setCuratorAccess,
  setDirections,
  setGoalProgress,
  setHelpNeed,
  setHotSeats,
  setIntegrations,
  setPersonBlocked,
  setPresence,
  setReminders,
  setTaskDone,
  switchGroup,
  toggleReaction,
} from "@/lib/mm/api";
import { telegramPhotoUrl, telegramUserId } from "@/lib/mm/telegram";
import type { ActionResult, DirectionKind, GroupState, ReactionKind } from "@/lib/mm/types";

type Ctx = {
  state: GroupState | null;
  loading: boolean;
  pending: boolean;
  error: string | null;
  notice: string | null;
  clearFlash: () => void;
  refresh: () => void;
  createGroup: (name: string) => Promise<ActionResult>;
  joinGroup: (code: string) => Promise<ActionResult>;
  switchGroup: (groupId: string) => Promise<ActionResult>;
  addByFriendCode: (groupId: string, code: string) => Promise<ActionResult>;
  removeMember: (groupId: string, memberId: string) => Promise<ActionResult>;
  leaveGroup: (groupId: string) => Promise<ActionResult>;
  deleteGroup: (groupId: string, confirm: string) => Promise<ActionResult>;
  setCuratorAccess: (userId: string, grant: boolean) => Promise<ActionResult>;
  setPersonBlocked: (userId: string, blocked: boolean) => Promise<ActionResult>;
  ownerRemoveMember: (groupId: string, userId: string) => Promise<ActionResult>;
  ownerDeleteGroup: (groupId: string) => Promise<ActionResult>;
  setIntegrations: (input: {
    groupId: string;
    chatUrl: string;
    telegramChatId: string;
    botToken?: string;
    clearBot?: boolean;
  }) => Promise<ActionResult>;
  setDirections: (input: { groupId: string; picks: { kind: DirectionKind; label?: string }[] }) => Promise<ActionResult>;
  createGoal: (input: {
    groupId: string;
    title: string;
    deadline: string;
    scope: "personal" | "group";
    directionId?: number;
  }) => Promise<ActionResult>;
  setGoalProgress: (groupId: string, goalId: number, progress: number) => Promise<ActionResult>;
  deleteGoal: (groupId: string, goalId: number) => Promise<ActionResult>;
  createTask: (input: {
    groupId: string;
    title: string;
    description: string;
    assigneeA: string;
    assigneeB: string;
  }) => Promise<ActionResult>;
  setTaskDone: (groupId: string, taskId: number, done: boolean) => Promise<ActionResult>;
  deleteTask: (groupId: string, taskId: number) => Promise<ActionResult>;
  addComment: (input: { groupId: string; targetType: "goal" | "task"; targetId: number; body: string }) => Promise<ActionResult>;
  toggleReaction: (input: {
    groupId: string;
    targetType: "goal" | "task";
    targetId: number;
    kind: ReactionKind;
  }) => Promise<ActionResult>;
  createPlace: (input: {
    groupId: string;
    name: string;
    address: string;
    lat: string;
    lng: string;
  }) => Promise<ActionResult>;
  deletePlace: (groupId: string, placeId: number) => Promise<ActionResult>;
  createMeeting: (input: {
    groupId: string;
    title: string;
    startsAt: string;
    placeId: string;
    notes: string;
    format?: "offline" | "online" | "mixed";
    joinUrl?: string;
    repeat?: "once" | "weekly" | "biweekly";
    seatMinutes?: number;
    hotSeats?: string[];
  }) => Promise<ActionResult>;
  deleteMeeting: (groupId: string, meetingId: number) => Promise<ActionResult>;
  markRead: (groupId: string) => Promise<ActionResult>;
  createCommitment: (input: { groupId: string; body: string; goalId?: number; week?: "next" }) => Promise<ActionResult>;
  setCommitment: (groupId: string, commitmentId: number, status: "open" | "done" | "missed", why?: string) => Promise<ActionResult>;
  setPresence: (groupId: string, meetingId: number, userId: string, present: boolean) => Promise<ActionResult>;
  addSeatNote: (input: { groupId: string; meetingId: number; userId: string; body: string }) => Promise<ActionResult>;
  setHotSeats: (input: { groupId: string; meetingId: number; userIds: string[]; seatMinutes?: number }) => Promise<ActionResult>;
  saveAppearance: (input: { theme: string; accent: string; paper: string; textSize: string }) => Promise<ActionResult>;
  setHelpNeed: (body: string) => Promise<ActionResult>;
  markBook: (bookId: string, status: "none" | "want" | "read") => Promise<ActionResult>;
  addWin: (groupId: string, body: string) => Promise<ActionResult>;
  reactWin: (groupId: string, winId: number) => Promise<ActionResult>;
  addCustomBadge: (input: { groupId: string; title: string; hint: string; condition: string }) => Promise<ActionResult>;
  setCommunity: (input: { groupId: string; name: string; logoUrl: string }) => Promise<ActionResult>;
  finishOnboarding: () => Promise<ActionResult>;
  logBreath: (meditationId: string) => Promise<ActionResult>;
  setReminders: (groupId: string, enabled: boolean) => Promise<ActionResult>;
  saveBook: (input: { title: string; author: string; about: string; category: string }) => Promise<ActionResult>;
};

const GroupCtx = createContext<Ctx | null>(null);

export function useGroup() {
  const value = useContext(GroupCtx);
  if (!value) throw new Error("Круг ещё не открыт");
  return value;
}

export function GroupProvider({ children }: { children: ReactNode }) {
  const user = useCurrentUser();
  const [state, setState] = useState<GroupState | null>(null);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [gen, setGen] = useState(0);
  const stateRef = useRef<GroupState | null>(null);
  stateRef.current = state;
  const hint = user?.displayName ?? "";

  useEffect(() => {
    if (!user?.id) return;
    let dead = false;
    if (!stateRef.current) setLoading(true);
    getState({ data: { displayName: hint, telegramId: telegramUserId(), photoUrl: telegramPhotoUrl() } })
      .then((res) => {
        if (dead) return;
        if (res.ok) {
          setState(res.state);
          setError(null);
        } else setError(res.error);
      })
      .catch((reason: unknown) => {
        if (!dead) setError(reason instanceof Error ? reason.message : "Нет связи");
      })
      .finally(() => {
        if (!dead) setLoading(false);
      });
    return () => {
      dead = true;
    };
  }, [user?.id, hint, gen]);

  useEffect(() => {
    if (!user?.id || telegramUserId()) return;
    let n = 0;
    const timer = window.setInterval(() => {
      n += 1;
      if (telegramUserId()) {
        window.clearInterval(timer);
        setGen((value) => value + 1);
      } else if (n > 20) {
        window.clearInterval(timer);
      }
    }, 300);
    return () => window.clearInterval(timer);
  }, [user?.id]);

  const commit = useCallback(async (work: () => Promise<ActionResult>) => {
    setPending(true);
    setError(null);
    try {
      const res = await work();
      if (res.ok) {
        setState(res.state);
        setNotice(res.notice);
      } else {
        setError(res.error);
      }
      return res;
    } catch (reason: unknown) {
      const message = reason instanceof Error ? reason.message : "Нет связи";
      setError(message);
      return { ok: false as const, error: message };
    } finally {
      setPending(false);
    }
  }, []);

  const value = useMemo<Ctx>(
    () => ({
      state,
      loading,
      pending,
      error,
      notice,
      clearFlash: () => {
        setError(null);
        setNotice(null);
      },
      refresh: () => setGen((n) => n + 1),
      createGroup: (name) => commit(() => createGroup({ data: { name, displayName: hint } })),
      joinGroup: (code) => commit(() => joinGroup({ data: { code, displayName: hint } })),
      switchGroup: (groupId) => commit(() => switchGroup({ data: { groupId } })),
      addByFriendCode: (groupId, code) => commit(() => addByFriendCode({ data: { groupId, code } })),
      removeMember: (groupId, memberId) => commit(() => removeMember({ data: { groupId, memberId } })),
      leaveGroup: (groupId) => commit(() => leaveGroup({ data: { groupId } })),
      deleteGroup: (groupId, confirm) => commit(() => deleteGroup({ data: { groupId, confirm } })),
      setCuratorAccess: (userId, grant) => commit(() => setCuratorAccess({ data: { userId, grant } })),
      setPersonBlocked: (userId, blocked) => commit(() => setPersonBlocked({ data: { userId, blocked } })),
      ownerRemoveMember: (groupId, userId) => commit(() => ownerRemoveMember({ data: { groupId, userId } })),
      ownerDeleteGroup: (groupId) => commit(() => ownerDeleteGroup({ data: { groupId } })),
      setIntegrations: (input) => commit(() => setIntegrations({ data: input })),
      setDirections: (input) => commit(() => setDirections({ data: input })),
      createGoal: (input) => commit(() => createGoal({ data: input })),
      setGoalProgress: (groupId, goalId, progress) =>
        commit(() => setGoalProgress({ data: { groupId, goalId, progress } })),
      deleteGoal: (groupId, goalId) => commit(() => deleteGoal({ data: { groupId, goalId } })),
      createTask: (input) => commit(() => createTask({ data: input })),
      setTaskDone: (groupId, taskId, done) => commit(() => setTaskDone({ data: { groupId, taskId, done } })),
      deleteTask: (groupId, taskId) => commit(() => deleteTask({ data: { groupId, taskId } })),
      addComment: (input) => commit(() => addComment({ data: input })),
      toggleReaction: (input) => commit(() => toggleReaction({ data: input })),
      createPlace: (input) => commit(() => createPlace({ data: input })),
      deletePlace: (groupId, placeId) => commit(() => deletePlace({ data: { groupId, placeId } })),
      createMeeting: (input) => commit(() => createMeeting({ data: input })),
      deleteMeeting: (groupId, meetingId) => commit(() => deleteMeeting({ data: { groupId, meetingId } })),
      markRead: (groupId) => commit(() => markNotificationsRead({ data: { groupId } })),
      createCommitment: (input) => commit(() => createCommitment({ data: input })),
      setCommitment: (groupId, commitmentId, status, why) =>
        commit(() => setCommitment({ data: { groupId, commitmentId, status, why: why ?? "" } })),
      setPresence: (groupId, meetingId, userId, present) =>
        commit(() => setPresence({ data: { groupId, meetingId, userId, present } })),
      addSeatNote: (input) => commit(() => addSeatNote({ data: input })),
      setHotSeats: (input) => commit(() => setHotSeats({ data: input })),
      saveAppearance: (input) => commit(() => saveAppearance({ data: input })),
      setHelpNeed: (body) => commit(() => setHelpNeed({ data: { body } })),
      markBook: (bookId, status) => commit(() => markBook({ data: { bookId, status } })),
      addWin: (groupId, body) => commit(() => addWin({ data: { groupId, body } })),
      reactWin: (groupId, winId) => commit(() => reactWin({ data: { groupId, winId } })),
      addCustomBadge: (input) => commit(() => addCustomBadge({ data: input })),
      setCommunity: (input) => commit(() => setCommunity({ data: input })),
      finishOnboarding: () => commit(() => finishOnboarding({ data: {} })),
      logBreath: (meditationId) => commit(() => logBreath({ data: { meditationId } })),
      setReminders: (groupId, enabled) => commit(() => setReminders({ data: { groupId, enabled } })),
      saveBook: (input) => commit(() => saveBook({ data: input })),
    }),
    [state, loading, pending, error, notice, commit, hint],
  );

  return <GroupCtx.Provider value={value}>{children}</GroupCtx.Provider>;
}
