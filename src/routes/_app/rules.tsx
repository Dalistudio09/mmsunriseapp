import { createFileRoute } from "@tanstack/react-router";
import { RulesText } from "@/components/rules-text";

export const Route = createFileRoute("/_app/rules")({ component: RulesPage });

function RulesPage() {
  return (
    <article className="card p-4">
      <RulesText />
    </article>
  );
}
