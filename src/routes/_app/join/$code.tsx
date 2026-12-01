import { useEffect, useRef, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useGroup } from "@/components/group-context";
import { Btn } from "@/components/ui";

export const Route = createFileRoute("/_app/join/$code")({ component: JoinPage });

function JoinPage() {
  const { code } = Route.useParams();
  const { loading, joinGroup } = useGroup();
  const navigate = useNavigate();
  const started = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (loading || started.current) return;
    started.current = true;
    void joinGroup(code).then((res) => {
      if (res.ok) void navigate({ to: "/" });
      else setError(res.error);
    });
  }, [loading, code, joinGroup, navigate]);

  return (
    <div className="card space-y-3 p-4">
      <h1 className="font-display text-2xl text-pine">Вход в группу</h1>
      <p className="text-sm text-muted">{error ? error : "Проверяем код…"}</p>
      {error ? (
        <Btn
          onClick={() => {
            started.current = false;
            setError(null);
            void joinGroup(code).then((res) => {
              if (res.ok) void navigate({ to: "/" });
              else setError(res.error);
            });
          }}
        >
          Попробовать снова
        </Btn>
      ) : null}
    </div>
  );
}
