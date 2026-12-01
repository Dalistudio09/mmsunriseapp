import type { DirectionKind } from "./directions";

export type { DirectionKind };

export type Role = "curator" | "member";

export type PlatformRole = "owner" | "curator" | "user";

export type ReactionKind = "warm" | "bravo" | "spark" | "together";

export type ReactionChip = {
  kind: ReactionKind;
  count: number;
  mine: boolean;
};

export type Comment = {
  id: number;
  userId: string;
  authorName: string;
  body: string;
  createdAt: string;
};

export type Goal = {
  id: number;
  ownerId: string | null;
  ownerName: string | null;
  directionId: number | null;
  title: string;
  deadline: string | null;
  status: "open" | "done";
  progress: number;
  createdAt: string;
  doneAt: string | null;
  comments: Comment[];
  reactions: ReactionChip[];
};

export type Task = {
  id: number;
  title: string;
  description: string | null;
  assigneeA: string;
  assigneeB: string;
  assigneeAName: string;
  assigneeBName: string;
  status: "open" | "done";
  doneAt: string | null;
  createdAt: string;
  comments: Comment[];
  reactions: ReactionChip[];
};

export type Place = {
  id: number;
  name: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  proposedByName: string;
};

export type Meeting = {
  id: number;
  title: string;
  startsAt: string;
  placeId: number | null;
  placeName: string | null;
  notes: string | null;
};

export type AppNotification = {
  id: number;
  kind: string;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
};

export type Member = {
  userId: string;
  displayName: string;
  role: Role;
  friendCode: string;
};

export type Direction = {
  id: number;
  userId: string;
  kind: DirectionKind;
  label: string;
};

export type GroupSummary = {
  id: string;
  name: string;
  role: Role;
};

export type DirectoryGroup = {
  id: string;
  name: string;
  leads: boolean;
};

export type DirectoryPerson = {
  userId: string;
  displayName: string;
  friendCode: string;
  platformRole: PlatformRole;
  blocked: boolean;
  groups: DirectoryGroup[];
};

export type ActiveGroup = {
  id: string;
  name: string;
  inviteCode: string;
  chatUrl: string | null;
  telegramChatId: string | null;
  botOn: boolean;
  role: Role;
  progress: number;
  members: Member[];
  directions: Direction[];
  goals: Goal[];
  tasks: Task[];
  places: Place[];
  meetings: Meeting[];
  notifications: AppNotification[];
  unread: number;
};

export type GroupState = {
  me: {
    userId: string;
    displayName: string;
    friendCode: string;
    platformRole: PlatformRole;
    blocked: boolean;
  };
  groups: GroupSummary[];
  active: ActiveGroup | null;
  directory: DirectoryPerson[] | null;
};

export type ActionResult =
  | { ok: true; state: GroupState; notice: string | null }
  | { ok: false; error: string };

export type MemberLogResult =
  | { ok: true; events: { at: string; summary: string }[] }
  | { ok: false; error: string };

export type BotTestResult =
  | { ok: true; username: string }
  | { ok: false; error: string };
