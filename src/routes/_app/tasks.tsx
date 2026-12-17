import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useGroup } from "@/components/group-context";
import { Thread } from "@/components/thread";
import { Btn, fieldClass, Field } from "@/components/ui";
import { tap } from "@/lib/mm/telegram";

export const Route = createFileRoute("/_app/tasks")({ component: TasksPage });

export function PairTasks({ nested = false }: { nested?: boolean }) {
  const { state, pending, createTask, setTaskDone, deleteTask } = useGroup();
  const active = state?.active;
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [kind, setKind] = useState<"pair" | "solo">("pair");
  if (!state || !active) return null;
  const pairReady = active.members.length >= 2;

  return (
    <div className="space-y-4">
      {nested ? (
        <p className="text-sm text-muted">Парные. Создаёт только куратор, закрывает пара.</p>
      ) : (
        <div>
          <h1 className="font-display text-3xl text-pine">Парные задания</h1>
          <p className="mt-1 text-sm text-muted">Парные. Создаёт только куратор, закрывает пара.</p>
        </div>
      )}
      {active.role === "curator" ? (
        <form
          className="card space-y-3 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            void createTask({ groupId: active.id, title, description, assigneeA: a, assigneeB: b, kind }).then((res) => {
              if (res.ok) {
                setTitle("");
                setDescription("");
              }
            });
          }}
        >
          <h2 className="font-display text-xl text-pine">Новое задание</h2>
          {pairReady ? (
            <>
              <div className="flex gap-2">
                <button type="button" className={`min-h-11 rounded-full px-3 text-sm font-semibold ${kind === "pair" ? "bg-pine text-cream" : "bg-cream text-pine"}`} onClick={() => setKind("pair")}>
                  Парное
                </button>
                <button type="button" className={`min-h-11 rounded-full px-3 text-sm font-semibold ${kind === "solo" ? "bg-pine text-cream" : "bg-cream text-pine"}`} onClick={() => setKind("solo")}>
                  Одиночное
                </button>
              </div>
              <Field label="Что сделать">
                <input value={title} onChange={(event) => setTitle(event.target.value)} className={fieldClass} maxLength={140} required />
              </Field>
              <Field label="Подробнее, если нужно">
                <textarea value={description} onChange={(event) => setDescription(event.target.value)} className={`${fieldClass} min-h-20`} maxLength={500} />
              </Field>
              <Field label="Первый">
                <select value={a} onChange={(event) => setA(event.target.value)} className={fieldClass} required>
                  <option value="">Выберите</option>
                  {active.members.map((member) => (
                    <option key={member.userId} value={member.userId}>
                      {member.displayName}
                    </option>
                  ))}
                </select>
              </Field>
              {kind === "pair" ? (
              <Field label="Второй">
                <select value={b} onChange={(event) => setB(event.target.value)} className={fieldClass} required>
                  <option value="">Выберите</option>
                  {active.members.map((member) => (
                    <option key={member.userId} value={member.userId}>
                      {member.displayName}
                    </option>
                  ))}
                </select>
              </Field>
              ) : null}
              <Btn type="submit" disabled={pending}>
                Поручить
              </Btn>
            </>
          ) : (
            <p className="text-sm text-muted">Нужен ещё хотя бы один участник. Пригласите его с главной.</p>
          )}
        </form>
      ) : null}
      {active.tasks.length === 0 ? <p className="card p-4 text-sm text-muted">Парных заданий пока нет.</p> : null}
      <ul className="space-y-3">
        {active.tasks.map((task) => {
          const involved =
            active.role === "curator" || task.assigneeA === state.me.userId || task.assigneeB === state.me.userId;
          return (
            <li key={task.id} className="card p-4">
              <div className="flex items-start justify-between gap-3">
                <h2 className="font-display text-xl text-pine">{task.title}</h2>
                <span className={`rounded-full px-3 py-1 text-xs font-semibold ${task.status === "done" ? "bg-pine-soft text-pine" : "bg-dawn text-gold-deep"}`}>
                  {task.status === "done" ? "сделано" : "в работе"}
                </span>
              </div>
              <p className="mt-1 text-sm text-muted">
                {task.kind === "solo" ? task.assigneeAName : `${task.assigneeAName} и ${task.assigneeBName}`}
              </p>
              {task.description ? <p className="mt-2 text-sm text-ink">{task.description}</p> : null}
              <div className="mt-3 flex flex-wrap gap-2">
                {involved ? (
                  <Btn
                    disabled={pending}
                    tone={task.status === "done" ? "ghost" : "pine"}
                    onClick={() => {
                      if (task.status !== "done") tap("medium");
                      void setTaskDone(active.id, task.id, task.status !== "done");
                    }}
                  >
                    {task.status === "done" ? "Снова открыть" : "Мы сделали"}
                  </Btn>
                ) : null}
                {active.role === "curator" ? (
                  <button type="button" className="min-h-11 px-2 text-sm text-muted" disabled={pending} onClick={() => void deleteTask(active.id, task.id)}>
                    Убрать
                  </button>
                ) : null}
              </div>
              <Thread targetType="task" targetId={task.id} comments={task.comments} reactions={task.reactions} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function TasksPage() {
  return <PairTasks />;
}
