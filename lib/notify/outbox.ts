import "server-only";

import { after } from "next/server";
import { getAdminDb } from "../db";
import { renderMessage, type MessageKind } from "./messages";
import { getSender } from "./providers";

// Sends the text messages the database has queued (see the notifications table in
// database/schema.sql). Runs right after each booking change, and on a schedule for
// reminders (app/api/notifications/run). Safe to run several times at once: each message
// is claimed by one run only, and a claim that's never finished is picked up again later.

const MAX_ATTEMPTS = 5;
// A confirmation or change notice that couldn't go out within this long is no longer useful.
const STALE_HOURS = 6;

export type OutboxResult = { connected: boolean; sent: number; failed: number; skipped: number; retrying: number };

type Due = {
  id: string;
  kind: MessageKind;
  to_phone: string;
  link_token: string | null;
  attempts: number;
  stale: boolean;
  reference: string;
  booking_status: string;
  started: boolean;
  date: string;
  time: string;
  services: string[];
  salon_name: string;
  salon_phone: string;
  enabled: boolean;
};

const siteUrl = () => (process.env.SITE_URL ?? "").trim().replace(/\/+$/, "") || null;

export async function runOutbox(limit = 20): Promise<OutboxResult> {
  const result: OutboxResult = { connected: false, sent: 0, failed: 0, skipped: 0, retrying: 0 };
  const sender = getSender();
  const db = getAdminDb();
  if (!sender || !db) return result;
  result.connected = true;

  const claimed = await db.query<{ id: string }>(
    `update notifications n
        set status = 'sending', attempts = n.attempts + 1, locked_until = now() + interval '2 minutes'
      where n.id in (select id from notifications
                      where (status = 'queued' and send_after <= now())
                         or (status = 'sending' and locked_until < now())
                      order by send_after
                      limit $1
                      for update skip locked)
      returning n.id`,
    [limit],
  );
  if (claimed.error) {
    console.error("Could not claim text messages:", claimed.error.message);
    return result;
  }
  if (claimed.data.length === 0) return result;

  const due = await db.query<Due>(
    `select n.id, n.kind, n.to_phone, n.link_token, n.attempts,
            (n.kind <> 'reminder' and n.created_at < now() - make_interval(hours => $2)) as stale,
            a.reference, a.status as booking_status, a.starts_at <= now() as started,
            to_char(a.starts_at at time zone 'Asia/Kathmandu', 'YYYY-MM-DD') as date,
            to_char(a.starts_at at time zone 'Asia/Kathmandu', 'HH24:MI') as time,
            coalesce((select array_agg(sv.name order by i.position)
                        from appointment_items i join services sv on sv.id = i.service_id
                       where i.appointment_id = a.id), '{}') as services,
            st.salon_name, st.phone as salon_phone, st.notifications_enabled as enabled
       from notifications n
       join appointments a on a.id = n.appointment_id
       cross join settings st
      where n.id = any($1::uuid[]) and st.id = 1`,
    [claimed.data.map((r) => r.id), STALE_HOURS],
  );
  if (due.error) {
    console.error("Could not read text messages:", due.error.message);
    return result;
  }

  for (const m of due.data) {
    const skip = !m.enabled
      ? "Text messages are turned off"
      : m.stale
        ? "Too late to be useful"
        : m.kind === "reminder" && (m.booking_status !== "confirmed" || m.started)
          ? "The booking is no longer coming up"
          : null;
    if (skip) {
      await finish(m.id, "skipped", skip);
      result.skipped++;
      continue;
    }

    const site = siteUrl();
    const body = renderMessage(m.kind, {
      salonName: m.salon_name,
      salonPhone: m.salon_phone,
      reference: m.reference,
      date: m.date,
      time: m.time,
      services: m.services,
      link: site && m.link_token ? `${site}/manage/${m.link_token}` : null,
      site,
    });

    let outcome;
    try {
      outcome = await sender.send(m.to_phone, body);
    } catch (e) {
      outcome = { ok: false as const, error: e instanceof Error ? e.message : "The provider didn't answer", retry: true };
    }

    if (outcome.ok) {
      await finish(m.id, "sent", null, outcome.ref ?? null);
      result.sent++;
    } else if (outcome.retry && m.attempts < MAX_ATTEMPTS) {
      // Try again later: 2, 4, 8, 16 minutes.
      await db.query(
        `update notifications set status = 'queued', locked_until = null, last_error = $2,
                send_after = now() + make_interval(mins => $3) where id = $1`,
        [m.id, outcome.error.slice(0, 300), 2 ** m.attempts],
      );
      result.retrying++;
    } else {
      await finish(m.id, "failed", outcome.error);
      result.failed++;
    }
  }
  return result;

  async function finish(id: string, status: "sent" | "failed" | "skipped", error: string | null, ref: string | null = null) {
    const { error: dbError } = await db!.query(
      `update notifications
          set status = $2, last_error = $3, provider_ref = $4, link_token = null, locked_until = null,
              sent_at = case when $2 = 'sent' then now() else sent_at end
        where id = $1`,
      [id, status, error?.slice(0, 300) ?? null, ref?.slice(0, 200) ?? null],
    );
    if (dbError) console.error("Could not record a text message's outcome:", dbError.message);
  }
}

/**
 * Sends anything due once the current response has gone, so a customer never waits on
 * the provider. Call it after anything that may have queued a message.
 */
export function sendSoon() {
  after(async () => {
    try {
      await runOutbox();
    } catch (e) {
      console.error("Text messages couldn't be sent:", e instanceof Error ? e.message : e);
    }
  });
}
