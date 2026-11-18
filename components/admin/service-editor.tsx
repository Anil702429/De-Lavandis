"use client";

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
import { InlineError, Switch } from "./ui";
import { useAdminAction } from "./use-admin-action";

type Draft = { name: string; category: string; description: string; price: string; duration: string };

const toInput = (d: Draft): ServiceInput => ({
  name: d.name,
  category: d.category,
  description: d.description,
  price_npr: Number(d.price),
  duration_min: Number(d.duration),
});

function ServiceFields({
  idPrefix,
  draft,
  categories,
  onChange,
}: {
  idPrefix: string;
  draft: Draft;
  categories: string[];
  onChange: (d: Draft) => void;
}) {
  const field = (key: keyof Draft) => ({
    id: `${idPrefix}-${key}`,
    value: draft[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...draft, [key]: e.target.value }),
  });
  return (
    <div className="grid gap-5 sm:grid-cols-6">
      <div className="sm:col-span-3">
        <Label htmlFor={`${idPrefix}-name`}>Name</Label>
        <Input {...field("name")} required />
      </div>
      <div className="sm:col-span-3">
        <Label htmlFor={`${idPrefix}-category`}>Category</Label>
        <Input {...field("category")} list={`${idPrefix}-categories`} required />
        <datalist id={`${idPrefix}-categories`}>
          {categories.map((c) => <option key={c} value={c} />)}
        </datalist>
      </div>
      <div className="sm:col-span-6">
        <Label htmlFor={`${idPrefix}-description`}>Description</Label>
        <Input {...field("description")} maxLength={240} />
      </div>
      <div className="sm:col-span-3">
        <Label htmlFor={`${idPrefix}-price`}>Price (NPR)</Label>
        <Input {...field("price")} type="number" inputMode="numeric" min={0} required />
      </div>
      <div className="sm:col-span-3">
        <Label htmlFor={`${idPrefix}-duration`}>Length (minutes, steps of 15)</Label>
        <Input {...field("duration")} type="number" inputMode="numeric" min={15} step={15} required />
      </div>
    </div>
  );
}

function ServiceRow({ service, categories }: { service: AdminService; categories: string[] }) {
  const initial: Draft = {
    name: service.name,
    category: service.category ?? "",
    description: service.description ?? "",
    price: String(service.price_npr),
    duration: String(service.duration_min),
  };
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(initial);
  const save = useAdminAction();
  const toggle = useAdminAction();

  return (
    <li className="py-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className={cn(!service.active && "opacity-55")}>
          <p className="text-lg">{service.name}</p>
          <p className="meta">
            {service.category ?? "Other"} · {formatNpr(service.price_npr)} · {formatDuration(service.duration_min)}
          </p>
        </div>
        <div className="flex items-center gap-4">
          <span className="meta text-sm">{service.active ? "Bookable online" : "Hidden"}</span>
          <Switch
            checked={service.active}
            disabled={toggle.pending}
            label={`${service.name}: bookable online`}
            onChange={(next) => toggle.run(() => setServiceActive(service.id, next))}
          />
          <Button variant="outline" size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? "Close" : "Edit"}
          </Button>
        </div>
      </div>
      <InlineError message={toggle.error} />

      {open && (
        <form
          className="mt-6 bg-warm-white p-6"
          onSubmit={(e) => {
            e.preventDefault();
            save.run(() => updateService(service.id, toInput(draft)), () => setOpen(false));
          }}
        >
          <ServiceFields idPrefix={`svc-${service.id}`} draft={draft} categories={categories} onChange={setDraft} />
          <p className="meta mt-4 text-sm">
            Price changes apply to new bookings. Existing bookings keep the price they were made at.
          </p>
          <InlineError message={save.error} />
          <div className="mt-6 flex gap-3">
            <Button type="submit" disabled={save.pending}>{save.pending ? "Saving…" : "Save changes"}</Button>
            <Button type="button" variant="quiet" onClick={() => { setDraft(initial); setOpen(false); }}>Cancel</Button>
          </div>
        </form>
      )}
    </li>
  );
}

export function ServiceEditor({ services }: { services: AdminService[] }) {
  const categories = [...new Set(services.map((s) => s.category).filter(Boolean))] as string[];
  const empty: Draft = { name: "", category: "", description: "", price: "", duration: "30" };
  const [draft, setDraft] = useState(empty);
  const add = useAdminAction();

  return (
    <>
      {services.length === 0 ? (
        <p className="meta">No services yet. Add the first one below.</p>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {services.map((service) => (
            <ServiceRow key={service.id} service={service} categories={categories} />
          ))}
        </ul>
      )}

      <section className="mt-16">
        <h2 className="title">Add a service</h2>
        <p className="meta mt-1">It appears on the site straight away. Then choose which staff can perform it.</p>
        <form
          className="mt-6 bg-warm-white p-6"
          onSubmit={(e) => {
            e.preventDefault();
            add.run(() => addService(toInput(draft)), () => setDraft(empty));
          }}
        >
          <ServiceFields idPrefix="new-service" draft={draft} categories={categories} onChange={setDraft} />
          <InlineError message={add.error} />
          <Button type="submit" disabled={add.pending} className="mt-6">
            {add.pending ? "Adding…" : "Add service"}
          </Button>
        </form>
      </section>
    </>
  );
}
