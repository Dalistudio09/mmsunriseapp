import { createFileRoute, Outlet } from "@tanstack/react-router";
import { WarmGate } from "@/components/gate";
import { GroupProvider } from "@/components/group-context";
import { Shell } from "@/components/shell";

export const Route = createFileRoute("/_app")({
  component: function AppLayout() {
    return (
      <WarmGate>
        <GroupProvider>
          <Shell>
            <Outlet />
          </Shell>
        </GroupProvider>
      </WarmGate>
    );
  },
});
