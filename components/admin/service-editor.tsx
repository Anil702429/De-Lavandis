"use client";

import Link from "next/link";
import { useState } from "react";
import {
  addService,
  setServiceActive,
  updateService,
  type ServiceInput,
} from "@/app/admin/_actions/services";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AdminService } from "@/lib/admin-data";
import { formatDuration, formatNpr } from "@/lib/services";
import { cn } from "@/lib/utils";
import { Caution, FieldError, InlineError, SaveStatus, Switch } from "./ui";
import { useAdminAction } from "./use-admin-action";

type Draft = { name: string; category: string; description: string; price: string; duration: string; buffer: string };
type Errors = Partial<Record<keyof Draft, string>>;

const toInput = (d: Draft): ServiceInput => ({
  name: d.name,
  category: d.category,
  description: d.description,
  price_npr: Number(d.price),
  duration_min: Number(d.duration),
  buffer_min: Number(d.buffer || 0),
});

/** Mirrors the server's rules, so mistakes show beside the field before anything is sent. */
function validate(d: Draft): Errors {
  const errors: Errors = {};
  if (d.name.trim().length < 2) errors.name = "Give the service a name.";
  if (d.category.trim().length < 2) errors.category = "Choose or type a category.";
  const price = Number(d.price);
  if (d.price.trim() === "" || !Number.isInteger(price) || price < 0) errors.price = "Enter a whole number of rupees, 0 or more.";
  else if (price > 1_000_000) errors.price = "That price looks too high.";
  const minutes = Number(d.duration);
  if (!Number.isInteger(minutes) || minutes < 15) errors.duration = "At least 15 minutes.";
  else if (minutes > 480) errors.duration = "At most 8 hours (480 minutes).";
  else if (minutes % 15 !== 0) errors.duration = "Use steps of 15 minutes, such as 30, 45 or 60.";
  const buffer = Number(d.buffer || 0);
  if (!Number.isInteger(buffer) || buffer < 0 || buffer > 60) errors.buffer = "Between 0 and 60 minutes.";
  else if (buffer % 5 !== 0) errors.buffer = "Use steps of 5 minutes, such as 5, 10 or 15.";
  return errors;
}

const same = (a: Draft, b: Draft) => (Object.keys(a) as (keyof Draft)[]).every((k) => a[k] === b[k]);

function ServiceFields({
  idPrefix,
  draft,
  errors,
  categories,
  onChange,
}: {
  idPrefix: string;
  draft: Draft;
  errors: Errors;
  categories: string[];
  onChange: (d: Draft) => void;
}) {
  const field = (key: keyof Draft) => ({
    id: `${idPrefix}-${key}`,
    value: draft[key],
    "aria-invalid": errors[key] ? true : undefined,
    "aria-describedby": errors[key] ? `${idPrefix}-${key}-error` : undefined,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...draft, [key]: e.target.value }),
  });
  const err = (key: keyof Draft) => <FieldError id={`${idPrefix}-${key}-error`} message={errors[key]} />;
  return (
    <div className="grid gap-5 sm:grid-cols-6">
      <div className="sm:col-span-3">
        <Label htmlFor={`${idPrefix}-name`}>Name</Label>
        <Input {...field("name")} maxLength={80} required />
        {err("name")}
      </div>
      <div className="sm:col-span-3">
        <Label htmlFor={`${idPrefix}-category`}>Category</Label>
        <Input {...field("category")} list={`${idPrefix}-categories`} maxLength={40} required />
        <datalist id={`${idPrefix}-categories`}>
          {categories.map((c) => <option key={c} value={c} />)}
        </datalist>
        {err("category")}
      </div>
      <div className="sm:col-span-6">
        <Label htmlFor={`${idPrefix}-description`}>
          Description <span className="font-normal text-ink-muted">(optional)</span>
        </Label>
        <Input {...field("description")} maxLength={240} />
      </div>
      <div className="sm:col-span-2">
        <Label htmlFor={`${idPrefix}-price`}>Price (NPR)</Label>
        <Input {...field("price")} type="number" inputMode="numeric" min={0} required />
        {err("price")}
      </div>
      <div className="sm:col-span-2">
        <Label htmlFor={`${idPrefix}-duration`}>Length (minutes, steps of 15)</Label>
        <Input {...field("duration")} type="number" inputMode="numeric" min={15} max={480} step={15} required />
        {err("duration")}
      </div>
      <div className="sm:col-span-2">
        <Label htmlFor={`${idPrefix}-buffer`}>Buffer after (minutes)</Label>
        <Input {...field("buffer")} type="number" inputMode="numeric" min={0} max={60} step={5} />
        {err("buffer") ?? null}
        {!errors.buffer && <p className="meta mt-1.5 text-xs">Time to clean up before the specialist&apos;s next client. Customers don&apos;t see it.</p>}
      </div>
    </div>
  );
}

function ServiceRow({
  service,
  categories,
  performers,
}: {
  service: AdminService;
  categories: string[];
  performers: number;
}) {
  const initial: Draft = {
    name: service.name,
    category: service.category ?? "",
    description: service.description ?? "",
    price: String(service.price_npr),
    duration: String(service.duration_min),
    buffer: String(service.buffer_min),
  };
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(initial);
  const [tried, setTried] = useState(false);
  const save = useAdminAction();
  const toggle = useAdminAction();
  const errors = tried ? validate(draft) : {};

  const close = () => {
    setDraft(initial);
    setTried(false);
    save.clearError();
    setOpen(false);
  };

  return (
    <li className="py-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className={cn("min-w-0", !service.active && "opacity-55")}>
          <p className="text-lg">{service.name}</p>
          <p className="meta">
            {service.category ?? "Other"} · {formatNpr(service.price_npr)} · {formatDuration(service.duration_min)}
            {service.buffer_min > 0 && ` + ${service.buffer_min} min buffer`}
          </p>
        </div>
        <div className="flex items-center gap-4">
          <SaveStatus saved={save.saved && !open} savedText="Saved" />
          <span className="meta text-sm">{service.active ? "Bookable online" : "Hidden"}</span>
          <Switch
            checked={service.active}
            disabled={toggle.pending}
            label={`${service.name}: bookable online`}
            onChange={(next) => toggle.run(() => setServiceActive(service.id, next))}
          />
          <Button variant="outline" size="sm" aria-expanded={open} onClick={() => (open ? close() : setOpen(true))}>
            {open ? "Close" : "Edit"}
          </Button>
        </div>
      </div>
      {service.active && performers === 0 && (
        <Caution className="mt-3">
          No one can perform this yet, so customers see no free times for it.{" "}
          <Link href="/admin/staff" className="link-line">Assign it on the Staff page</Link>
        </Caution>
      )}
      <InlineError message={toggle.error} />

      {open && (
        <form
          noValidate
          className="rise mt-6 bg-warm-white p-6"
          onSubmit={(e) => {
            e.preventDefault();
            setTried(true);
            if (Object.keys(validate(draft)).length) return;
            save.run(() => updateService(service.id, toInput(draft)), () => { setTried(false); setOpen(false); });
          }}
        >
          <ServiceFields idPrefix={`svc-${service.id}`} draft={draft} errors={errors} categories={categories} onChange={setDraft} />
          <p className="meta mt-4 text-sm">
            Price changes apply to new bookings. Existing bookings keep the price they were made at.
          </p>
          <InlineError message={save.error} />
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={save.pending}>{save.pending ? "Saving…" : "Save changes"}</Button>
            <Button type="button" variant="quiet" onClick={close}>Cancel</Button>
            <SaveStatus saved={false} dirty={!same(draft, initial)} className="ml-2" />
          </div>
        </form>
      )}
    </li>
  );
}

export function ServiceEditor({
  services,
  performers,
}: {
  services: AdminService[];
  performers: Record<string, number>;
}) {
  const categories = [...new Set(services.map((s) => s.category).filter(Boolean))] as string[];
  const empty: Draft = { name: "", category: "", description: "", price: "", duration: "30", buffer: "0" };
  const [draft, setDraft] = useState(empty);
  const [tried, setTried] = useState(false);
  const [added, setAdded] = useState<string | null>(null);
  const add = useAdminAction();
  const errors = tried ? validate(draft) : {};

  return (
    <>
      {services.length === 0 ? (
        <p className="meta border-y border-line py-12 text-center">No services yet. Add the first one below.</p>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {services.map((service) => (
            <ServiceRow key={service.id} service={service} categories={categories} performers={performers[service.id] ?? 0} />
          ))}
        </ul>
      )}

      <section className="mt-16">
        <h2 className="title">Add a service</h2>
        <p className="meta mt-1">It appears on the site straight away. Then choose which staff can perform it.</p>
        <form
          noValidate
          className="mt-6 bg-warm-white p-6"
          onSubmit={(e) => {
            e.preventDefault();
            setTried(true);
            if (Object.keys(validate(draft)).length) return;
            const name = draft.name.trim();
            add.run(() => addService(toInput(draft)), () => { setAdded(name); setDraft(empty); setTried(false); });
          }}
        >
          <ServiceFields idPrefix="new-service" draft={draft} errors={errors} categories={categories} onChange={setDraft} />
          <InlineError message={add.error} />
          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
            <Button type="submit" disabled={add.pending}>
              {add.pending ? "Adding…" : "Add service"}
            </Button>
            <span role="status" aria-live="polite" className="text-sm">
              {add.saved && added && (
                <span className="pop text-success">
                  Added {added}. Next,{" "}
                  <Link href="/admin/staff" className="link-line text-espresso">choose who performs it</Link>.
                </span>
              )}
            </span>
          </div>
        </form>
      </section>
    </>
  );
}
