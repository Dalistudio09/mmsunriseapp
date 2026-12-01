import { useState } from "react";
import { Flame, Heart, Sparkles, Users } from "lucide-react";
import type { Comment, ReactionChip, ReactionKind } from "@/lib/mm/types";
import { formatWhen } from "@/lib/mm/format";
import { useGroup } from "./group-context";
import { Btn, fieldClass } from "./ui";

const REACTIONS: { kind: ReactionKind; label: string; icon: typeof Heart }[] = [
  { kind: "warm", label: "Тепло", icon: Heart },
  { kind: "bravo", label: "Браво", icon: Sparkles },
  { kind: "spark", label: "Искра", icon: Flame },
  { kind: "together", label: "Вместе", icon: Users },
];

export function Thread({
  targetType,
  targetId,
  comments,
  reactions,
}: {
  targetType: "goal" | "task";
  targetId: number;
  comments: Comment[];
  reactions: ReactionChip[];
}) {
  const { state, pending, addComment, toggleReaction } = useGroup();
  const [body, setBody] = useState("");
  const [open, setOpen] = useState(false);
  const groupId = state?.active?.id;
  if (!groupId) return null;

  return (
    <div className="mt-3 space-y-3 border-t border-line pt-3">
      <div className="flex flex-wrap gap-2">
        {REACTIONS.map((item) => {
          const chip = reactions.find((reaction) => reaction.kind === item.kind);
          const Icon = item.icon;
          const mine = chip?.mine;
          return (
            <button
              key={item.kind}
              type="button"
              disabled={pending}
              aria-pressed={mine}
              onClick={() => void toggleReaction({ groupId, targetType, targetId, kind: item.kind })}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-sm transition-transform duration-150 active:scale-[0.96] disabled:opacity-50 ${mine ? "border-pine bg-pine-soft text-pine" : "border-line bg-cream text-muted"}`}
            >
              <Icon className="size-4" aria-hidden="true" />
              {item.label}
              <span className="tabular-nums">{chip?.count ?? 0}</span>
            </button>
          );
        })}
      </div>
      <button type="button" className="min-h-11 text-sm font-semibold text-gold-deep" onClick={() => setOpen((v) => !v)}>
        {open ? "Скрыть отклики" : `Отклики · ${comments.length}`}
      </button>
      {open ? (
        <div className="space-y-3">
          {comments.length === 0 ? <p className="text-sm text-muted">Пока тихо. Коротко — до пяти откликов с человека.</p> : null}
          <ul className="space-y-2">
            {comments.map((comment) => (
              <li key={comment.id} className="rounded-2xl bg-cream px-3 py-2">
                <p className="text-sm text-ink">{comment.body}</p>
                <p className="mt-1 text-xs text-muted">
                  {comment.authorName}
                  {comment.createdAt ? ` · ${formatWhen(comment.createdAt)}` : ""}
                </p>
              </li>
            ))}
          </ul>
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const text = body.trim();
              if (!text) return;
              void addComment({ groupId, targetType, targetId, body: text }).then((res) => {
                if (res?.ok) setBody("");
              });
            }}
          >
            <input
              value={body}
              maxLength={240}
              onChange={(event) => setBody(event.target.value)}
              placeholder="Короткий отклик"
              className={fieldClass}
            />
            <Btn type="submit" disabled={pending || body.trim().length === 0}>
              Ок
            </Btn>
          </form>
        </div>
      ) : null}
    </div>
  );
}
