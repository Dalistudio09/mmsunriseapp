import { useState, type ButtonHTMLAttributes, type ReactNode } from "react";

type Tone = "pine" | "ghost" | "gold";

const tones: Record<Tone, string> = {
  pine: "bg-pine text-cream",
  gold: "bg-gold text-pine-deep",
  ghost: "border border-line bg-paper text-pine",
};

export function Btn({
  tone = "pine",
  className = "",
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone }) {
  return (
    <button
      type={type}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-transform duration-150 ease-out active:not-disabled:scale-[0.96] disabled:opacity-50 ${tones[tone]} ${className}`}
      {...props}
    />
  );
}

export const fieldClass =
  "w-full min-h-11 rounded-2xl border border-line bg-cream px-3 py-2 text-base text-ink outline-none focus:border-pine";

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium text-ink">{label}</span>
      {children}
    </label>
  );
}

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  return (
    <Btn
      tone="ghost"
      onClick={() => {
        void navigator.clipboard
          .writeText(value)
          .then(() => {
            setDone(true);
            setHint(null);
            window.setTimeout(() => setDone(false), 1600);
          })
          .catch(() => setHint("Скопируйте вручную"));
      }}
    >
      {hint ?? (done ? "Скопировано" : label)}
    </Btn>
  );
}

export function Flash({
  error,
  notice,
  onClose,
}: {
  error: string | null;
  notice: string | null;
  onClose: () => void;
}) {
  if (!error && !notice) return null;
  return (
    <div
      className={`flex items-start justify-between gap-3 rounded-2xl px-3 py-3 text-sm ${error ? "bg-pine text-cream" : "bg-pine-soft text-pine"}`}
      role="status"
    >
      <p>{error ?? notice}</p>
      <button type="button" className="min-h-11 shrink-0 px-2 font-semibold" onClick={onClose}>
        Ок
      </button>
    </div>
  );
}
