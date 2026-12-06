import { useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useGroup } from "@/components/group-context";
import { Thread } from "@/components/thread";
import { Btn, fieldClass, Field } from "@/components/ui";
import { shortTitle, type DirectionKind } from "@/lib/mm/directions";
import { deadlineLate, formatDay } from "@/lib/mm/format";
import { tap } from "@/lib/mm/telegram";
import type { Direction, Goal } from "@/lib/mm/types";
import { PairTasks } from "./tasks";

export const Route = createFileRoute("/_app/goals")({ component: GoalsPage });

const SINGLES: { kind: DirectionKind; label: string }[] = [
  { kind: "health", label: "Здоровье" },
  { kind: "family", label: "Семья / Отношения" },
  { kind: "growth", label: "Развитие / Обучение" },
];

type Bucket = {
  key: string;
  kind: DirectionKind | "loose";
  title: string;
  mineId: number | null;
  goals: Goal[];
};

function bucketKey(kind: DirectionKind, label: string) {
  return kind === "other" ? `other:${label.trim().toLowerCase()}` : kind;
}

function buildBuckets(directions: Direction[], goals: Goal[], myId: string) {
  const shared = goals.filter((goal) => goal.ownerId == null);
  const map = new Map<string, Bucket>();

  function ensure(key: string, kind: DirectionKind | "loose", title: string) {
    let bucket = map.get(key);
    if (!bucket) {
      bucket = { key, kind, title, mineId: null, goals: [] };
      map.set(key, bucket);
    }
    return bucket;
  }

  for (const direction of directions) {
    if (direction.userId !== myId) continue;
    const bucket = ensure(bucketKey(direction.kind, direction.label), direction.kind, shortTitle(direction.kind, direction.label));
    bucket.mineId = direction.id;
  }

  const loose: Goal[] = [];
  for (const goal of goals) {
    if (goal.ownerId == null) continue;
    const direction = directions.find((item) => item.id === goal.directionId);
    if (!direction) {
      loose.push(goal);
      continue;
    }
    ensure(bucketKey(direction.kind, direction.label), direction.kind, shortTitle(direction.kind, direction.label)).goals.push(goal);
  }

  for (const bucket of map.values()) {
    bucket.goals.sort((a, b) => Number(a.ownerId !== myId) - Number(b.ownerId !== myId));
  }

  const keep = (bucket: Bucket | undefined): bucket is Bucket => Boolean(bucket && (bucket.mineId != null || bucket.goals.length > 0));
  const money = (["money_business", "money_career"] as const).map((kind) => map.get(kind)).filter(keep);
  const rest = (["health", "family", "growth"] as const)
    .map((kind) => map.get(kind))
    .filter(keep)
    .concat(
      [...map.values()]
        .filter((bucket) => bucket.kind === "other" && (bucket.mineId != null || bucket.goals.length > 0))
        .sort((a, b) => a.title.localeCompare(b.title, "ru")),
    );

  return { money, rest, loose, shared };
}

function GoalsPage() {
  const { state, pending, setDirections, createGoal, setGoalProgress, deleteGoal } = useGroup();
  const active = state?.active;
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState<"goals" | "pairs">("goals");
  if (!state || !active) return null;

  const mine = active.directions.filter((direction) => direction.userId === state.me.userId);
  const board = buildBuckets(active.directions, active.goals, state.me.userId);
  const showPicker = mine.length === 0 || editing;
  const tabs = (
    <div className="grid grid-cols-2 gap-2">
      <button type="button" className={`min-h-11 rounded-2xl text-sm font-semibold ${tab === "goals" ? "bg-pine text-cream" : "border border-line bg-paper text-ink"}`} onClick={() => setTab("goals")}>
        Цели
      </button>
      <button type="button" className={`min-h-11 rounded-2xl text-sm font-semibold ${tab === "pairs" ? "bg-pine text-cream" : "border border-line bg-paper text-ink"}`} onClick={() => setTab("pairs")}>
        Парные задания
      </button>
    </div>
  );

  if (tab === "pairs") {
    return (
      <div className="space-y-4">
        <h1 className="font-display text-3xl text-pine">Цели</h1>
        {tabs}
        <PairTasks nested />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-3xl text-pine">Цели</h1>
        <p className="mt-1 text-sm text-muted">
          {mine.length
            ? "По направлениям, не одной кучей. У каждой цели — срок, прогресс, отклики и реакции."
            : "Сначала 1–3 направления. Потом в каждом — свои цели."}
        </p>
      </div>
      {tabs}

      {showPicker ? (
        <DirectionPicker
          initial={mine}
          pending={pending}
          onCancel={mine.length ? () => setEditing(false) : undefined}
          onSave={(picks) =>
            setDirections({ groupId: active.id, picks }).then((res) => {
              if (res.ok) setEditing(false);
              return res;
            })
          }
        />
      ) : (
        <button type="button" className="min-h-11 text-sm font-semibold text-gold-deep" onClick={() => setEditing(true)}>
          Изменить направления · {mine.length} из 3
        </button>
      )}

      {board.money.length ? (
        <section className="space-y-4">
          <h2 className="px-1 font-display text-2xl text-pine">Деньги</h2>
          {board.money.map((bucket) => (
            <DirectionBlock
              key={bucket.key}
              bucket={bucket}
              nested
              myId={state.me.userId}
              role={active.role}
              pending={pending}
              onCreate={(title, deadline) =>
                createGoal({
                  groupId: active.id,
                  title,
                  deadline,
                  scope: "personal",
                  directionId: bucket.mineId ?? undefined,
                })
              }
              onProgress={(goalId, progress) => setGoalProgress(active.id, goalId, progress)}
              onDelete={(goalId) => void deleteGoal(active.id, goalId)}
            />
          ))}
        </section>
      ) : null}

      {board.rest.map((bucket) => (
        <DirectionBlock
          key={bucket.key}
          bucket={bucket}
          myId={state.me.userId}
          role={active.role}
          pending={pending}
          onCreate={(title, deadline) =>
            createGoal({
              groupId: active.id,
              title,
              deadline,
              scope: "personal",
              directionId: bucket.mineId ?? undefined,
            })
          }
          onProgress={(goalId, progress) => setGoalProgress(active.id, goalId, progress)}
          onDelete={(goalId) => void deleteGoal(active.id, goalId)}
        />
      ))}

      {board.loose.length ? (
        <section className="space-y-3">
          <h2 className="px-1 font-display text-2xl text-pine">Без направления</h2>
          <ul className="space-y-3">
            {board.loose.map((goal) => (
              <GoalCard
                key={goal.id}
                goal={goal}
                myId={state.me.userId}
                canEdit={goal.ownerId === state.me.userId || active.role === "curator"}
                pending={pending}
                onProgress={(progress) => setGoalProgress(active.id, goal.id, progress)}
                onDelete={goal.ownerId === state.me.userId || active.role === "curator" ? () => void deleteGoal(active.id, goal.id) : undefined}
              />
            ))}
          </ul>
        </section>
      ) : null}

      {board.shared.length > 0 || active.role === "curator" ? (
        <section className="space-y-3">
          <div className="px-1">
            <h2 className="font-display text-2xl text-pine">Общие цели</h2>
            <p className="text-sm text-muted">На весь круг. Ставит куратор.</p>
          </div>
          {active.role === "curator" ? (
            <NewGoal
              pending={pending}
              label="Новая общая цель"
              onCreate={(title, deadline) => createGoal({ groupId: active.id, title, deadline, scope: "group" })}
            />
          ) : null}
          {board.shared.length === 0 ? <p className="px-1 text-sm text-muted">Общих целей пока нет.</p> : null}
          <ul className="space-y-3">
            {board.shared.map((goal) => (
              <GoalCard
                key={goal.id}
                goal={goal}
                myId={state.me.userId}
                canEdit
                pending={pending}
                onProgress={(progress) => setGoalProgress(active.id, goal.id, progress)}
                onDelete={active.role === "curator" ? () => void deleteGoal(active.id, goal.id) : undefined}
              />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function DirectionPicker({
  initial,
  pending,
  onSave,
  onCancel,
}: {
  initial: Direction[];
  pending: boolean;
  onSave: (picks: { kind: DirectionKind; label?: string }[]) => Promise<{ ok: boolean }>;
  onCancel?: () => void;
}) {
  const [picked, setPicked] = useState<DirectionKind[]>(() => initial.map((direction) => direction.kind));
  const [other, setOther] = useState(() => initial.find((direction) => direction.kind === "other")?.label ?? "");
  const full = picked.length >= 3;

  function toggle(kind: DirectionKind) {
    setPicked((current) => {
      if (current.includes(kind)) return current.filter((item) => item !== kind);
      if (current.length >= 3) return current;
      return [...current, kind];
    });
  }

  const otherOn = picked.includes("other");
  const ready = picked.length >= 1 && picked.length <= 3 && (!otherOn || other.trim().length >= 2);

  return (
    <form
      className="card space-y-3 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        void onSave(picked.map((kind) => ({ kind, label: kind === "other" ? other.trim() : undefined })));
      }}
    >
      <div>
        <h2 className="font-display text-xl text-pine">Направления</h2>
        <p className="mt-1 text-sm text-muted">От 1 до 3. Бизнес и карьера считаются отдельно.</p>
      </div>
      <div className="space-y-2 rounded-2xl bg-cream p-3">
        <p className="text-xs font-semibold tracking-widest text-gold-deep uppercase">Деньги</p>
        <PickRow kind="money_business" label="Бизнес" on={picked.includes("money_business")} locked={full} onToggle={toggle} />
        <PickRow kind="money_career" label="Карьера" on={picked.includes("money_career")} locked={full} onToggle={toggle} />
      </div>
      {SINGLES.map((item) => (
        <PickRow key={item.kind} kind={item.kind} label={item.label} on={picked.includes(item.kind)} locked={full} onToggle={toggle} />
      ))}
      <div className="space-y-2">
        <PickRow kind="other" label="Другое" on={otherOn} locked={full} onToggle={toggle} />
        {otherOn ? (
          <Field label="Своё название">
            <input value={other} onChange={(event) => setOther(event.target.value)} className={fieldClass} maxLength={40} placeholder="Например, творчество" required />
          </Field>
        ) : null}
      </div>
      <p className="text-sm text-muted">Выбрано {picked.length} из 3</p>
      <div className="flex gap-2">
        <Btn type="submit" disabled={pending || !ready}>
          Сохранить
        </Btn>
        {onCancel ? (
          <Btn type="button" tone="ghost" onClick={onCancel}>
            Отмена
          </Btn>
        ) : null}
      </div>
    </form>
  );
}

function PickRow({
  kind,
  label,
  on,
  locked,
  onToggle,
}: {
  kind: DirectionKind;
  label: string;
  on: boolean;
  locked: boolean;
  onToggle: (kind: DirectionKind) => void;
}) {
  const disabled = locked && !on;
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={() => onToggle(kind)}
      className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl border px-3 text-left text-sm font-semibold ${on ? "border-pine bg-pine-soft text-pine" : "border-line bg-paper text-ink"} disabled:opacity-50`}
    >
      {label}
      <span className={`grid size-5 shrink-0 place-items-center rounded-full border ${on ? "border-pine bg-pine" : "border-line bg-paper"}`} aria-hidden="true">
        {on ? <span className="size-2 rounded-full bg-cream" /> : null}
      </span>
    </button>
  );
}

function DirectionBlock({
  bucket,
  nested,
  myId,
  role,
  pending,
  onCreate,
  onProgress,
  onDelete,
}: {
  bucket: Bucket;
  nested?: boolean;
  myId: string;
  role: "curator" | "member";
  pending: boolean;
  onCreate: (title: string, deadline: string) => Promise<{ ok: boolean }>;
  onProgress: (goalId: number, progress: number) => Promise<{ ok: boolean }>;
  onDelete: (goalId: number) => void;
}) {
  const Heading = nested ? "h3" : "h2";
  return (
    <section className="space-y-3">
      <div className="px-1">
        {bucket.kind === "other" ? <p className="text-xs font-semibold tracking-widest text-gold-deep uppercase">Другое</p> : null}
        <Heading className={`font-display text-pine ${nested ? "text-xl" : "text-2xl"}`}>{bucket.title}</Heading>
      </div>
      {bucket.mineId != null ? <NewGoal pending={pending} label="Новая цель" onCreate={onCreate} /> : null}
      {bucket.goals.length === 0 ? <p className="px-1 text-sm text-muted">Целей пока нет.</p> : null}
      <ul className="space-y-3">
        {bucket.goals.map((goal) => (
          <GoalCard
            key={goal.id}
            goal={goal}
            myId={myId}
            canEdit={goal.ownerId === myId || role === "curator"}
            pending={pending}
            onProgress={(progress) => onProgress(goal.id, progress)}
            onDelete={goal.ownerId === myId || role === "curator" ? () => onDelete(goal.id) : undefined}
          />
        ))}
      </ul>
    </section>
  );
}

function NewGoal({
  pending,
  label,
  onCreate,
}: {
  pending: boolean;
  label: string;
  onCreate: (title: string, deadline: string) => Promise<{ ok: boolean }>;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [deadline, setDeadline] = useState("");
  if (!open) {
    return (
      <Btn tone="ghost" className="w-full" onClick={() => setOpen(true)}>
        {label}
      </Btn>
    );
  }
  return (
    <form
      className="card space-y-3 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void onCreate(title, deadline).then((res) => {
          if (res.ok) {
            setTitle("");
            setDeadline("");
            setOpen(false);
          }
        });
      }}
    >
      <Field label="Цель">
        <input value={title} onChange={(event) => setTitle(event.target.value)} className={fieldClass} maxLength={120} required />
      </Field>
      <Field label="Срок, если есть">
        <input value={deadline} onChange={(event) => setDeadline(event.target.value)} type="date" className={fieldClass} />
      </Field>
      <div className="flex gap-2">
        <Btn type="submit" disabled={pending}>
          Поставить
        </Btn>
        <Btn type="button" tone="ghost" onClick={() => setOpen(false)}>
          Отмена
        </Btn>
      </div>
    </form>
  );
}

function GoalCard({
  goal,
  myId,
  canEdit,
  pending,
  onProgress,
  onDelete,
}: {
  goal: Goal;
  myId: string;
  canEdit: boolean;
  pending: boolean;
  onProgress: (progress: number) => Promise<{ ok: boolean }>;
  onDelete?: () => void;
}) {
  const [local, setLocal] = useState(goal.progress);
  const localRef = useRef(goal.progress);
  const serverRef = useRef(goal.progress);
  const queued = useRef<number | null>(null);
  const flight = useRef(false);
  serverRef.current = goal.progress;

  useEffect(() => {
    if (!flight.current && queued.current == null) {
      localRef.current = goal.progress;
      setLocal(goal.progress);
    }
  }, [goal.progress]);

  function send(next: number) {
    queued.current = next;
    if (flight.current) return;
    flight.current = true;
    const pump = async () => {
      while (queued.current != null) {
        const target = queued.current;
        queued.current = null;
        const res = await onProgress(target);
        if (!res.ok && queued.current == null) {
          localRef.current = serverRef.current;
          setLocal(serverRef.current);
        }
      }
      flight.current = false;
    };
    void pump();
  }

  function setTo(next: number) {
    const value = Math.max(0, Math.min(100, next));
    localRef.current = value;
    setLocal(value);
    if (value >= 100) tap("medium");
    send(value);
  }

  const late = deadlineLate(goal.deadline, goal.status);
  const someoneElse = goal.ownerId != null && goal.ownerId !== myId;
  return (
    <li className="card p-4">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-display text-xl text-pine">{goal.title}</h3>
        <span className="text-sm font-semibold text-pine tabular-nums">{local}%</span>
      </div>
      {someoneElse ? <p className="mt-1 text-sm text-muted">{goal.ownerName || "Участник"}</p> : null}
      {goal.deadline ? (
        <p className={`mt-1 text-sm ${late ? "text-gold-deep" : "text-muted"}`}>
          {late ? "Срок прошёл · " : "до "}
          {formatDay(goal.deadline)}
        </p>
      ) : null}
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-cream">
        <div className="h-full rounded-full bg-pine" style={{ width: `${local}%` }} />
      </div>
      {canEdit ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Btn tone="ghost" disabled={local === 0} onClick={() => setTo(localRef.current - 10)}>
            −10
          </Btn>
          <Btn tone="ghost" disabled={local === 100} onClick={() => setTo(localRef.current + 10)}>
            +10
          </Btn>
          <Btn disabled={local === 100} onClick={() => setTo(100)}>
            Готово
          </Btn>
          {onDelete ? (
            <button type="button" className="min-h-11 px-2 text-sm text-muted" disabled={pending} onClick={onDelete}>
              Убрать
            </button>
          ) : null}
        </div>
      ) : null}
      <Thread targetType="goal" targetId={goal.id} comments={goal.comments} reactions={goal.reactions} />
    </li>
  );
}
