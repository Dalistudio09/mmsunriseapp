import { createFileRoute } from "@tanstack/react-router";
import { OwnerDesk } from "@/components/onboarding";
import { useGroup } from "@/components/group-context";

export const Route = createFileRoute("/_app/owner")({ component: OwnerPage });

function OwnerPage() {
  const { state } = useGroup();
  if (!state) return null;
  if (state.me.platformRole !== "owner") {
    return (
      <div className="card p-4">
        <h1 className="font-display text-2xl text-pine">Администратор</h1>
        <p className="mt-2 text-sm text-muted">Этот раздел только у владельца.</p>
      </div>
    );
  }
  return <OwnerDesk />;
}
