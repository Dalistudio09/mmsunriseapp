import { createFileRoute } from "@tanstack/react-router";
import { ensureDbReady } from "@/lib/db";
import { handleTelegramUpdate } from "@/lib/mm/bot-start";

export const Route = createFileRoute("/api/telegram")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        await ensureDbReady();
        return handleTelegramUpdate(request);
      },
    },
  },
});
