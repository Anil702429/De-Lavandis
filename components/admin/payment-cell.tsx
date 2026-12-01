"use client";

import { useState } from "react";
import { recordPayment, voidPayment } from "@/app/admin/_actions/payments";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AdminAppointment } from "@/lib/admin-data";
import { PAYMENT_METHODS, type PaymentMethod } from "@/lib/payments";
import { formatNpr } from "@/lib/services";
import { cn } from "@/lib/utils";
import { useAdminAction } from "./use-admin-action";

const button = "h-8 rounded-[2px] border px-2.5 text-xs transition-colors duration-200 disabled:opacity-50";

/** How much of a booking is paid, and recording a payment for it. */
export function PaymentCell({ booking: a, canVoid }: { booking: AdminAppointment; canVoid: boolean }) {
  const live = a.payments.filter((p) => !p.voided);
  const paid = live.reduce((n, p) => n + p.amount_npr, 0);
  const left = a.price_npr - paid;
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(String(Math.max(left, 0)));
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [note, setNote] = useState("");
  const save = useAdminAction();
  const voiding = useAdminAction();
  const n = Number(amount);
  const amountError = !Number.isInteger(n) || n < 1 ? "Enter a whole number of rupees." : null;
  const takes = a.status === "confirmed" || a.status === "completed";

  const summary =
    live.length === 0
      ? a.status === "cancelled" ? null : "Not paid"
      : `Paid ${formatNpr(paid)} · ${[...new Set(live.map((p) => PAYMENT_METHODS[p.method]))].join(", ")}${left > 0 ? ` · ${formatNpr(left)} left` : left < 0 ? ` · ${formatNpr(-left)} over` : ""}`;

  return (
    <div className="text-xs" data-payment={a.reference}>
      {summary && (
        <p className={cn(live.length && left <= 0 ? "text-success" : "text-ink-muted")} data-payment-summary>
          {summary}
        </p>
      )}
      {(takes || a.payments.length > 0) && !open && (
        <button
          type="button"
          onClick={() => { setAmount(String(Math.max(left, 0) || "")); setOpen(true); }}
          className={cn(button, "mt-1.5 border-espresso/30 hover:border-espresso")}
          aria-label={`Payments: ${a.customer_name}, ${a.reference}`}
        >
          {takes && left > 0 ? "Take payment" : "Payments"}
        </button>
      )}
      {open && (
        <div className="rise mt-2 max-w-[17rem] border-l-2 border-champagne pl-3 whitespace-normal" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
          {a.payments.length > 0 && (
            <ul className="mb-3 space-y-1">
              {a.payments.map((p) => (
                <li key={p.id} className={cn("flex items-center justify-between gap-2", p.voided && "text-ink-muted line-through")}>
                  <span className="tabular-nums">{formatNpr(p.amount_npr)} · {PAYMENT_METHODS[p.method]}{p.note && ` · ${p.note}`}</span>
                  {canVoid && !p.voided && (
                    <button type="button" disabled={voiding.pending} className="link-line text-xs text-danger"
                      onClick={() => voiding.run(() => voidPayment(p.id))} aria-label={`Void ${formatNpr(p.amount_npr)} ${PAYMENT_METHODS[p.method]}`}>
                      Void
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {voiding.error && <p role="alert" className="mb-2 text-danger">{voiding.error}</p>}
          {takes && (
            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                if (amountError) return;
                save.run(() => recordPayment(a.id, { amount_npr: n, method, note }), () => { setOpen(false); setNote(""); });
              }}
            >
              <Label htmlFor={`pay-${a.id}-amount`} className="text-xs">Amount (NPR)</Label>
              <Input id={`pay-${a.id}-amount`} type="number" inputMode="numeric" min={1} value={amount} onChange={(e) => setAmount(e.target.value)}
                className="h-9" aria-invalid={amountError ? true : undefined} />
              <fieldset className="mt-2">
                <legend className="sr-only">Paid by</legend>
                <div className="flex flex-wrap gap-1">
                  {(Object.keys(PAYMENT_METHODS) as PaymentMethod[]).map((m) => (
                    <label key={m} className={cn(button, "inline-flex cursor-pointer items-center", method === m ? "border-espresso bg-espresso text-warm-white" : "border-line bg-warm-white")}>
                      <input type="radio" name={`pay-${a.id}-method`} value={m} checked={method === m} onChange={() => setMethod(m)} className="sr-only" />
                      {PAYMENT_METHODS[m]}
                    </label>
                  ))}
                </div>
              </fieldset>
              <Label htmlFor={`pay-${a.id}-note`} className="mt-2 text-xs">Note <span className="font-normal text-ink-muted">(optional)</span></Label>
              <Input id={`pay-${a.id}-note`} value={note} maxLength={120} onChange={(e) => setNote(e.target.value)} className="h-9" placeholder="Discount, tip…" />
              {amountError && <p className="mt-1 text-danger">{amountError}</p>}
              {save.error && <p role="alert" className="mt-1 text-danger">{save.error}</p>}
              <div className="mt-2 flex gap-1.5">
                <button type="submit" disabled={save.pending || !!amountError} className={cn(button, "border-espresso bg-espresso text-warm-white")}>
                  {save.pending ? "Saving…" : `Record ${amountError ? "" : formatNpr(n)}`}
                </button>
                <button type="button" onClick={() => setOpen(false)} className={cn(button, "border-espresso/30")}>Close</button>
              </div>
            </form>
          )}
          {!takes && <button type="button" onClick={() => setOpen(false)} className={cn(button, "border-espresso/30")}>Close</button>}
        </div>
      )}
      <p role="status" aria-live="polite">{save.saved && <span className="pop text-success">Payment recorded.</span>}{voiding.saved && <span className="pop">Payment voided.</span>}</p>
    </div>
  );
}
