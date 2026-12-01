import type { ReactNode } from "react";

export function BootScreen({
  label = "Mastermind sunrise",
  detail,
  action,
}: {
  label?: string;
  detail?: string | null;
  action?: ReactNode;
}) {
  return (
    <main className="grid min-h-dvh place-items-center bg-cream px-6 text-center text-ink">
      <div className="max-w-xs space-y-3">
        <p className="text-xs font-semibold tracking-widest text-gold-deep uppercase">Mastermind</p>
        <h1 className="font-display text-3xl text-pine">sunrise</h1>
        <p className="text-sm text-muted">{label}</p>
        {detail ? <p className="text-sm text-pine">{detail}</p> : null}
        {action}
      </div>
    </main>
  );
}
