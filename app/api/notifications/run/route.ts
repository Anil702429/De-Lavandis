import { createHash, timingSafeEqual } from "node:crypto";
import { runOutbox } from "@/lib/notify/outbox";

// Sends any text messages that are due, chiefly reminders. Call it every few minutes from
// a scheduler (the hosting's cron, or a monitoring service), with the secret from
// NOTIFY_CRON_SECRET:
//
//   POST /api/notifications/run
//   Authorization: Bearer <NOTIFY_CRON_SECRET>
//
// Without that secret configured, the address doesn't exist.

export const dynamic = "force-dynamic";

const digest = (s: string) => createHash("sha256").update(s).digest();

function authorized(request: Request) {
  const secret = process.env.NOTIFY_CRON_SECRET ?? "";
  if (secret.length < 24) return null; // not configured (or too short to be safe)
  const given = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  return timingSafeEqual(digest(given), digest(secret));
}

export async function POST(request: Request) {
  const ok = authorized(request);
  if (ok === null) return new Response("Not found", { status: 404 });
  if (!ok) return new Response("Unauthorized", { status: 401 });
  const result = await runOutbox(50);
  return Response.json(result, { headers: { "cache-control": "no-store" } });
}
