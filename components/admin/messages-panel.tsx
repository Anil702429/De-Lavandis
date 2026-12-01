"use client";

import { useState, useTransition } from "react";
import { sendDueMessages, setMessagesEnabled, setReminderHours } from "@/app/admin/_actions/messages";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { MessageOverview } from "@/lib/admin-data";
import { formatTime, toNepal } from "@/lib/booking";
import { cn } from "@/lib/utils";
import { Caution, FieldError, InlineError, SaveStatus, Switch } from "./ui";
import { useAdminAction } from "./use-admin-action";

const KIND = { confirmation: "Confirmation", reminder: "Reminder", moved: "Moved", cancelled: "Cancelled" } as const;
const STATUS = { queued: "Waiting", sending: "Sending", sent: "Sent", failed: "Failed", skipped: "Not sent" } as const;

const stamp = (iso: string) => {
  const t = toNepal(iso);
  const d = new Date(`${t.date}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short" });
  return `${d}, ${formatTime(t.time)}`;
};

/** Customer text messages: on/off, reminder timing, and what was sent. Owners only. */
export function MessagesPanel({ overview, provider }: { overview: MessageOverview; provider: string | null }) {
  const toggle = useAdminAction();
  const hoursAction = useAdminAction();
  const [hours, setHours] = useState(String(overview.reminder_hours));
  const [sending, startSending] = useTransition();
  const [sendNote, setSendNote] = useState<string | null>(null);
  const n = Number(hours);
  const hoursError = !Number.isInteger(n) || n < 1 || n > 72 ? "Between 1 and 72 hours." : null;

  return (
    <section className="mt-16" aria-labelledby="messages-heading" data-messages>
      <h2 id="messages-heading" className="title">Text messages to customers</h2>
      <p className="meta mt-1 max-w-[62ch]">
        A confirmation with the customer&apos;s change-or-cancel link when they book, a reminder before the appointment,
        and a note if the salon moves or cancels it. Moves and cancellations a customer makes themselves get a
        confirmation too.
      </p>

      <p className={cn("mt-4 text-sm", provider ? "text-espresso" : "text-[#7a5a2e]")} data-provider>
        {provider ? `Sending through: ${provider}.` : "No text message provider is connected yet, so messages can't be turned on."}
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-4 bg-warm-white p-5">
        <Switch
          checked={overview.enabled}
          disabled={toggle.pending || (!provider && !overview.enabled)}
          label="Send text messages"
          onChange={(next) => toggle.run(() => setMessagesEnabled(next))}
        />
        <div>
          <p>{overview.enabled ? "Text messages are on" : "Text messages are off"}</p>
          <p className="meta text-sm">
            {overview.enabled ? "New bookings, moves and cancellations send a message." : "Nothing is sent or queued."}
          </p>
        </div>
      </div>
      <InlineError message={toggle.error} />

      <form
        noValidate
        className="mt-6 flex flex-wrap items-end gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!hoursError) hoursAction.run(() => setReminderHours(n));
        }}
      >
        <div>
          <Label htmlFor="reminder-hours">Send reminders (hours before)</Label>
          <Input id="reminder-hours" type="number" inputMode="numeric" min={1} max={72} value={hours} className="w-32"
            aria-invalid={hoursError ? true : undefined} aria-describedby="reminder-hours-error" onChange={(e) => setHours(e.target.value)} />
          <FieldError id="reminder-hours-error" message={hoursError} />
        </div>
        <Button type="submit" size="sm" variant="outline" disabled={hoursAction.pending || !!hoursError}>Save</Button>
        <SaveStatus saved={hoursAction.saved} dirty={hours !== String(overview.reminder_hours)} />
      </form>
      <InlineError message={hoursAction.error} />
      <p className="meta mt-2 text-xs">Bookings made closer to the appointment than this get no reminder.</p>

      <div className="mt-10 flex flex-wrap items-baseline justify-between gap-3">
        <h3 className="font-medium">Recent messages</h3>
        <div className="flex items-center gap-3">
          <span className="meta text-sm tabular-nums">{overview.waiting} waiting</span>
          {provider && (
            <Button
              size="sm"
              variant="outline"
              disabled={sending}
              onClick={() =>
                startSending(async () => {
                  setSendNote(null);
                  const r = await sendDueMessages().catch(() => null);
                  setSendNote(
                    !r || !r.ok
                      ? (r && !r.ok ? r.message : "That didn't reach the server.")
                      : `Sent ${r.result.sent}, failed ${r.result.failed}, not sent ${r.result.skipped}${r.result.retrying ? `, trying again later ${r.result.retrying}` : ""}.`,
                  );
                })
              }
            >
              {sending ? "Sending…" : "Send due messages now"}
            </Button>
          )}
        </div>
      </div>
      <p role="status" aria-live="polite" className="text-sm">{sendNote}</p>
      {!provider && overview.waiting > 0 && (
        <Caution className="mt-2">Messages are waiting, but nothing can send them until a provider is connected.</Caution>
      )}
      {overview.recent.length === 0 ? (
        <p className="meta mt-3 border-y border-line py-6 text-center text-sm">No messages yet.</p>
      ) : (
        <ul className="mt-3 divide-y divide-line border-y border-line text-sm" data-message-log>
          {overview.recent.map((m) => (
            <li key={m.id} className="grid gap-1 py-3 sm:grid-cols-[8.5rem_7rem_1fr_auto] sm:items-baseline sm:gap-4">
              <span className="meta tabular-nums">{stamp(m.sent_at ?? m.send_after)}</span>
              <span>{KIND[m.kind]}</span>
              <span className="min-w-0">
                {m.customer_name} <span className="meta">· {m.reference} · {m.to_phone}</span>
                {m.last_error && m.status !== "sent" && <span className="meta block text-xs">{m.last_error}</span>}
              </span>
              <span className={cn("text-xs font-medium", m.status === "sent" ? "text-success" : m.status === "failed" ? "text-danger" : "text-ink-muted")}>
                {STATUS[m.status]}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
