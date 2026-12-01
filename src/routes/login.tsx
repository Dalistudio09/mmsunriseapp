import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { authClient } from "@/lib/auth/client";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { Tree } from "@/components/tree";
import { Btn, fieldClass, Field } from "@/components/ui";

export const Route = createFileRoute("/login")({ component: LoginPage });

function humanAuthError(message: string | undefined) {
  const text = (message ?? "").toLowerCase();
  if (text.includes("exist") || text.includes("already")) return "Такая почта уже есть — войдите";
  if (text.includes("password")) return "Пароль не короче 8 знаков";
  if (text.includes("invalid email") || text.includes("email")) return "Проверьте почту";
  if (text.includes("invalid origin")) return "Не удалось войти из этого окна";
  if (text.includes("user not found") || text.includes("invalid")) return "Почта или пароль не подошли";
  return message || "Не получилось войти";
}

function LoginPage() {
  const { user, isPending } = useCurrentUserState();
  const navigate = useNavigate();
  const [mounted, setMounted] = useState(false);
  const [mode, setMode] = useState<"in" | "up">("up");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (mounted && !isPending && user) void navigate({ to: "/" });
  }, [mounted, isPending, user, navigate]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "up") {
        const res = await authClient.signUp.email({ email: email.trim(), password, name: name.trim() });
        if (res.error) {
          setError(humanAuthError(res.error.message));
          return;
        }
      } else {
        const res = await authClient.signIn.email({ email: email.trim(), password });
        if (res.error) {
          setError(humanAuthError(res.error.message));
          return;
        }
      }
      await authClient.getSession();
      await navigate({ to: "/" });
    } catch (reason) {
      setError(reason instanceof Error ? humanAuthError(reason.message) : "Не получилось войти");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col gap-5 bg-cream px-4 py-8 text-ink">
      <Tree progress={12} className="overflow-hidden rounded-3xl" />
      <div>
        <p className="text-xs font-semibold tracking-widest text-gold-deep uppercase">Mastermind</p>
        <h1 className="font-display text-4xl text-pine">sunrise</h1>
        <p className="mt-2 text-sm text-muted">
          Закрытый круг. Админа отдельно нет: откройте бота своим Telegram и создайте вход — роль привяжется сама.
        </p>
      </div>
      <form className="card space-y-3 p-4" onSubmit={(event) => void submit(event)}>
        <div className="grid grid-cols-2 rounded-full bg-cream p-1">
          <button
            type="button"
            className={`min-h-11 rounded-full text-sm font-semibold ${mode === "up" ? "bg-pine text-cream" : "text-muted"}`}
            onClick={() => setMode("up")}
          >
            Новый круг
          </button>
          <button
            type="button"
            className={`min-h-11 rounded-full text-sm font-semibold ${mode === "in" ? "bg-pine text-cream" : "text-muted"}`}
            onClick={() => setMode("in")}
          >
            Уже есть вход
          </button>
        </div>
        {mode === "up" ? (
          <Field label="Как к вам обращаться">
            <input value={name} onChange={(event) => setName(event.target.value)} className={fieldClass} maxLength={40} required />
          </Field>
        ) : null}
        <Field label="Почта">
          <input value={email} onChange={(event) => setEmail(event.target.value)} type="email" autoComplete="email" className={fieldClass} required />
        </Field>
        <Field label="Пароль">
          <input
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            type="password"
            autoComplete={mode === "up" ? "new-password" : "current-password"}
            minLength={8}
            className={fieldClass}
            required
          />
        </Field>
        {error ? <p className="text-sm text-pine">{error}</p> : null}
        <Btn type="submit" disabled={busy} className="w-full">
          {busy ? "Секунду…" : mode === "up" ? "Создать вход" : "Войти"}
        </Btn>
      </form>
    </main>
  );
}
