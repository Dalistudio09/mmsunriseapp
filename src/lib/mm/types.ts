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
  kind: "solo" | "pair";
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
  format: "offline" | "online" | "mixed";
  joinUrl: string | null;
  repeat: "once" | "weekly" | "biweekly";
  hotSeats: string[];
  seatMinutes: number;
};

export type AppNotification = {
  id: number;
  kind: string;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
};

export type CuratorKind = "offline" | "online" | "both";

export type Member = {
  userId: string;
  displayName: string;
  role: Role;
  friendCode: string;
  curatorKind: CuratorKind | null;
  excluded: boolean;
};

export type Direction = {
  id: number;
  userId: string;
  kind: DirectionKind;
  label: string;
};

export type CommitmentStatus = "open" | "done" | "missed";

export type Commitment = {
  id: number;
  userId: string;
  authorName: string;
  weekKey: string;
  body: string;
  status: CommitmentStatus;
  why: string | null;
  goalId: number | null;
  meetingId: number | null;
};

export type PersonCard = {
  userId: string;
  photoUrl: string | null;
  helpNeed: string | null;
  commitmentsDone: number;
  meetingsAttended: number;
  hotSeats: number;
};

export type WinPost = {
  id: number;
  userId: string;
  authorName: string;
  body: string;
  createdAt: string;
  reactions: number;
  mine: boolean;
};

export type BookCard = {
  id: string;
  title: string;
  author: string;
  about: string;
  category: string;
  status: "none" | "want" | "read";
};

export type BadgeCard = {
  id: string;
  title: string;
  hint: string;
  earned: boolean;
  custom: boolean;
};

export type SeatNote = {
  id: number;
  meetingId: number;
  userId: string;
  authorId: string;
  authorName: string;
  body: string;
};

export type Appearance = {
  theme: "light" | "dark" | "auto";
  accent: "pine" | "blue" | "wine" | "graphite" | "gold" | "violet";
  paper: "cream" | "white" | "gray";
  textSize: "normal" | "large";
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
  commitments: Commitment[];
  weekKey: string;
  remindersOn: boolean;
  communityName: string | null;
  logoUrl: string | null;
  people: PersonCard[];
  wins: WinPost[];
  books: BookCard[];
  badges: BadgeCard[];
  quote: { body: string; author: string };
  presence: { meetingId: number; userId: string }[];
  seatNotes: SeatNote[];
  onboarded: boolean;
  appearance: Appearance;
  curatorKind: "offline" | "online" | "both" | null;
  rating: { userId: string; displayName: string; points: number; rank: number; excluded: boolean }[];
  fines: { id: number; userId: string; displayName: string; amountKzt: number; status: "unpaid" | "paid"; kind: string }[];
  exclusions: { id: number; userId: string; displayName: string; reason: string; status: string; weekKey: string | null }[];
  giftFund: number;
  myReport: string | null;
  hotSlots: { id: number; userId: string; startsAt: string; problem: string | null; tried: string | null; desired: string | null; status: string }[];
};

export type OwnerPulse = {
  groups: number;
  members: number;
  commitmentsDone: number;
  commitmentsTotal: number;
  attendance: number;
};

export type GroupState = {
  me: {
    userId: string;
    displayName: string;
    friendCode: string;
    platformRole: PlatformRole;
    blocked: boolean;
    helpNeed: string | null;
  };
  groups: GroupSummary[];
  active: ActiveGroup | null;
  directory: DirectoryPerson[] | null;
  stats: OwnerPulse | null;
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
