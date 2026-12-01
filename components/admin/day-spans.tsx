"use client";

import { useState } from "react";
import type { SpanInput } from "@/app/admin/_actions/closures";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AffectedBooking } from "@/lib/admin-data";
import type { ActionResult } from "@/lib/admin-gate";
import { dayParts, formatTime, nowInNepal, toNepal } from "@/lib/booking";
import { telHref } from "@/lib/phone";
import { Caution, FieldError, InlineError, SaveStatus } from "./ui";
import { useAdminAction } from "./use-admin-action";

export type DaySpan = { id: string; starts_on: string; ends_on: string; text: string; affected: AffectedBooking[] };

const day = (d: string) => {
  const p = dayParts(d);
  return `${p.weekday} ${p.day} ${p.month}`;
};
export const formatSpan = (from: string, to: string) => (from === to ? day(from) : `${day(from)} – ${day(to)}`);

/** Bookings still on days that are now closed or off: listed so the salon can call each customer. */
function Affected({ bookings, who }: { bookings: AffectedBooking[]; who: string }) {
  if (bookings.length === 0) return null;
  return (
    <div className="mt-3" data-affected>
      <Caution>
        {bookings.length === 1 ? "1 booking is" : `${bookings.length} bookings are`} still on {who}. They
        haven&apos;t been cancelled: call each customer to arrange another time, then cancel or move it.
      </Caution>
      <ul className="mt-2 space-y-1 pl-3.5 text-sm">
        {bookings.map((b) => {
          const at = toNepal(b.starts_at);
          return (
            <li key={b.reference} className="flex flex-wrap gap-x-3">
              <span className="tabular-nums">{day(at.date)}, {formatTime(at.time)}</span>
              <span>{b.customer_name}</span>
              <a href={telHref(b.customer_phone)} className="link-line font-normal tabular-nums">{b.customer_phone}</a>
              <span className="meta">{b.reference}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function SpanRow({ span, onRemove, affectedWho }: { span: DaySpan; onRemove: (id: string) => Promise<ActionResult>; affectedWho: string }) {
  const remove = useAdminAction();
  return (
    <li className="py-4" data-span={`${span.starts_on}..${span.ends_on}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p>
          <span className="tabular-nums">{formatSpan(span.starts_on, span.ends_on)}</span>
          {span.text && <span className="meta"> · {span.text}</span>}
        </p>
        <Button variant="quiet" size="sm" disabled={remove.pending} onClick={() => remove.run(() => onRemove(span.id))}>
          {remove.pending ? "Removing…" : "Remove"}
        </Button>
      </div>
      <InlineError message={remove.error} />
      <Affected bookings={span.affected} who={affectedWho} />
    </li>
  );
}

/** A list of whole-day ranges (closures or days off) with a form to add one. */
export function DaySpans({
  idPrefix,
  spans,
  onAdd,
  onRemove,
  textLabel,
  textPlaceholder,
  empty,
  addLabel,
  affectedWho,
}: {
  idPrefix: string;
  spans: DaySpan[];
  onAdd: (input: SpanInput) => Promise<ActionResult>;
  onRemove: (id: string) => Promise<ActionResult>;
  textLabel: string;
  textPlaceholder: string;
  empty: string;
  addLabel: string;
  affectedWho: string;
}) {
  const [today] = useState(() => nowInNepal().date);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [text, setText] = useState("");
  const [tried, setTried] = useState(false);
  const add = useAdminAction();
  const end = to || from;
  const fromError = tried && !from ? "Choose the first day." : null;
  const toError = tried && from && end < from ? "The last day can't be before the first." : null;

  return (
    <div>
      {spans.length === 0 ? (
        <p className="meta py-4 text-sm">{empty}</p>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {spans.map((s) => <SpanRow key={s.id} span={s} onRemove={onRemove} affectedWho={affectedWho} />)}
        </ul>
      )}
      <form
        noValidate
        className="mt-5 grid gap-4 sm:grid-cols-[repeat(3,minmax(0,1fr))_auto] sm:items-start"
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (!from || end < from) return;
          add.run(() => onAdd({ starts_on: from, ends_on: end, text }), () => {
            setFrom(""); setTo(""); setText(""); setTried(false);
          });
        }}
      >
        <div>
          <Label htmlFor={`${idPrefix}-from`}>First day</Label>
          <Input id={`${idPrefix}-from`} type="date" min={today} value={from}
            aria-invalid={fromError ? true : undefined} aria-describedby={fromError ? `${idPrefix}-from-error` : undefined}
            onChange={(e) => setFrom(e.target.value)} />
          <FieldError id={`${idPrefix}-from-error`} message={fromError} />
        </div>
        <div>
          <Label htmlFor={`${idPrefix}-to`}>Last day <span className="font-normal text-ink-muted">(if more than one)</span></Label>
          <Input id={`${idPrefix}-to`} type="date" min={from || today} value={to}
            aria-invalid={toError ? true : undefined} aria-describedby={toError ? `${idPrefix}-to-error` : undefined}
            onChange={(e) => setTo(e.target.value)} />
          <FieldError id={`${idPrefix}-to-error`} message={toError} />
        </div>
        <div>
          <Label htmlFor={`${idPrefix}-text`}>{textLabel} <span className="font-normal text-ink-muted">(optional)</span></Label>
          <Input id={`${idPrefix}-text`} value={text} maxLength={80} placeholder={textPlaceholder} onChange={(e) => setText(e.target.value)} />
        </div>
        <div className="sm:pt-[1.6rem]">
          <Button type="submit" size="sm" disabled={add.pending}>{add.pending ? "Adding…" : addLabel}</Button>
        </div>
      </form>
      <InlineError message={add.error} />
      <SaveStatus saved={add.saved} savedText="Added" className="mt-2 block" />
    </div>
  );
}
