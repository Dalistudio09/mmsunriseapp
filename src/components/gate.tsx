import { useEffect, useState, type ReactNode } from "react";
import { Navigate } from "@tanstack/react-router";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { BootScreen } from "./boot";

export function WarmGate({ children }: { children: ReactNode }) {
  const { user, isPending } = useCurrentUserState();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || isPending) return <BootScreen label="Открываем круг…" />;
  if (!user) return <Navigate to="/login" />;
  return children;
}
