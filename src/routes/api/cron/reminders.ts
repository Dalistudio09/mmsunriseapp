import { createFileRoute } from "@tanstack/react-router";
import { ensureDbReady } from "@/lib/db";
import { runReminders } from "@/lib/mm/reminders";

export const Route = createFileRoute("/api/cron/reminders")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const secret = process.env.CRON_SECRET?.trim() ?? "";
        const header = request.headers.get("authorization") ?? "";
        if (!secret || header !== `Bearer ${secret}`) return new Response("unauthorized", { status: 401 });
        await ensureDbReady();
        const result = await runReminders();
        return Response.json(result);
      },
    },
  },
});
