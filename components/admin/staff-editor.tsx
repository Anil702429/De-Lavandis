"use client";

import { useState } from "react";
import {
  addStaff,
  setStaffHours,
  setStaffServices,
  updateStaff,
} from "@/app/admin/_actions/staff";
import { addTimeOff, removeTimeOff } from "@/app/admin/_actions/closures";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AdminService, AdminStaff, StaffHours } from "@/lib/admin-data";
import { cn } from "@/lib/utils";
import { DaySpans, formatSpan } from "./day-spans";
import { Caution, DemoTag, FieldError, InlineError, SaveStatus, Switch } from "./ui";
import { useAdminAction } from "./use-admin-action";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

type DayRow = { working: boolean; start: string; end: string };

function toRows(hours: StaffHours[], open: string, close: string): DayRow[] {
  return DAYS.map((_, weekday) => {
    const h = hours.find((x) => x.weekday === weekday);
    return h ? { working: true, start: h.start_time, end: h.end_time } : { working: false, start: open, end: close };
  });
}

const sameRows = (a: DayRow[], b: DayRow[]) =>
  a.every((r, i) => r.working === b[i].working && (!r.working || (r.start === b[i].start && r.end === b[i].end)));

function summarizeHours(hours: StaffHours[]) {
  if (hours.length === 0) return "No working hours set";
  const off = DAYS.filter((_, i) => !hours.some((h) => h.weekday === i));
  return off.length === 0 ? "Works every day" : `Off ${off.join(", ")}`;
}

function StaffCard({
  person,
  services,
  open,
  close,
}: {
  person: AdminStaff;
  services: AdminService[];
  open: string;
  close: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const [name, setName] = useState(person.name);
  const [role, setRole] = useState(person.role);
  const [skills, setSkills] = useState(person.staff_services.map((s) => s.service_id));
  const [rows, setRows] = useState(() => toRows(person.staff_hours, open, close));
  const details = useAdminAction();
  const toggle = useAdminAction();
  const skillsAction = useAdminAction();
  const hoursAction = useAdminAction();
  const [saved, setSaved] = useState<string | null>(null);
  const [triedHours, setTriedHours] = useState(false);

  const serviceNames = services.filter((s) => person.staff_services.some((x) => x.service_id === s.id)).map((s) => s.name);
  const savedSkills = person.staff_services.map((s) => s.service_id);
  const detailsDirty = name !== person.name || role !== person.role;
  const skillsDirty = skills.length !== savedSkills.length || skills.some((id) => !savedSkills.includes(id));
  const hoursDirty = !sameRows(rows, toRows(person.staff_hours, open, close));
  const badDays = rows.map((r) => r.working && r.end <= r.start);
  const gaps = [
    serviceNames.length === 0 && "no services",
    person.staff_hours.length === 0 && "no working hours",
  ].filter(Boolean);

  return (
    <li className="py-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className={cn(!person.active && "opacity-55")}>
          <p className="flex items-center gap-2 text-lg">{person.name} {person.is_demo && <DemoTag />}</p>
          <p className="meta">{person.role || "No role set"}</p>
          <p className="meta mt-1 text-sm">
            {serviceNames.length ? serviceNames.join(", ") : "No services assigned"} · {summarizeHours(person.staff_hours)}
          </p>
          {person.time_off.length > 0 && (
            <p className="meta mt-1 text-sm" data-time-off-summary>
              Away {person.time_off.slice(0, 2).map((o) => formatSpan(o.starts_on, o.ends_on)).join(", ")}
              {person.time_off.length > 2 && ` and ${person.time_off.length - 2} more`}
            </p>
          )}
        </div>
        <div className="flex items-center gap-4">
          <span className="meta text-sm">{person.active ? "Taking bookings" : "Not taking bookings"}</span>
          <Switch
            checked={person.active}
            disabled={toggle.pending}
            label={`${person.name}: taking bookings`}
            onChange={(next) => toggle.run(() => updateStaff(person.id, { name: person.name, role: person.role, active: next }))}
          />
          <Button variant="outline" size="sm" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            {expanded ? "Close" : "Edit"}
          </Button>
        </div>
      </div>
      {person.active && gaps.length > 0 && (
        <Caution className="mt-3">
          Can&apos;t be booked yet: {gaps.join(" and ")}. Open Edit to set {gaps.length > 1 ? "them" : "it"}.
        </Caution>
      )}
      {!expanded && person.time_off.some((o) => o.affected.length > 0) && (
        <Caution className="mt-3">
          Still booked on a day {person.name} is away. Open Edit to see who to call.
        </Caution>
      )}
      <InlineError message={toggle.error} />

      {expanded && (
        <div className="mt-6 space-y-px bg-line">
          {/* Name and role */}
          <form
            className="bg-warm-white p-6"
            onSubmit={(e) => {
              e.preventDefault();
              setSaved(null);
              details.run(() => updateStaff(person.id, { name, role, active: person.active }), () => setSaved("details"));
            }}
          >
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <Label htmlFor={`${person.id}-name`}>Name</Label>
                <Input id={`${person.id}-name`} value={name} onChange={(e) => setName(e.target.value)} required />
              </div>
              <div>
                <Label htmlFor={`${person.id}-role`}>Role</Label>
                <Input id={`${person.id}-role`} value={role} onChange={(e) => setRole(e.target.value)} />
              </div>
            </div>
            <InlineError message={details.error} />
            <div className="mt-5 flex items-center gap-4">
              <Button type="submit" size="sm" disabled={details.pending}>{details.pending ? "Saving…" : "Save details"}</Button>
              <SaveStatus saved={saved === "details" && !detailsDirty} dirty={detailsDirty} />
            </div>
          </form>

          {/* Services they perform */}
          <form
            className="bg-warm-white p-6"
            onSubmit={(e) => {
              e.preventDefault();
              setSaved(null);
              skillsAction.run(() => setStaffServices(person.id, skills), () => setSaved("skills"));
            }}
          >
            <fieldset>
              <legend className="mb-1 text-sm font-medium">Services they perform</legend>
              <p className="meta mb-4 text-sm">Bookings for these services can be assigned to {person.name}.</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {services.map((service) => (
                  <label key={service.id} className="flex min-h-11 items-center gap-3">
                    <input
                      type="checkbox"
                      className="size-4 accent-espresso"
                      checked={skills.includes(service.id)}
                      onChange={(e) =>
                        setSkills(e.target.checked ? [...skills, service.id] : skills.filter((id) => id !== service.id))
                      }
                    />
                    {service.name}
                    {!service.active && <span className="meta text-xs">(hidden)</span>}
                  </label>
                ))}
              </div>
            </fieldset>
            <InlineError message={skillsAction.error} />
            {skills.length === 0 && (
              <Caution className="mt-3">With no services ticked, no bookings can be assigned to {person.name}.</Caution>
            )}
            <div className="mt-5 flex items-center gap-4">
              <Button type="submit" size="sm" disabled={skillsAction.pending}>{skillsAction.pending ? "Saving…" : "Save services"}</Button>
              <SaveStatus saved={saved === "skills" && !skillsDirty} dirty={skillsDirty} />
            </div>
          </form>

          {/* Weekly hours */}
          <form
            className="bg-warm-white p-6"
            onSubmit={(e) => {
              e.preventDefault();
              setSaved(null);
              setTriedHours(true);
              if (badDays.some(Boolean)) return;
              const hours = rows.flatMap((r, weekday) => (r.working ? [{ weekday, start_time: r.start, end_time: r.end }] : []));
              hoursAction.run(() => setStaffHours(person.id, hours), () => { setSaved("hours"); setTriedHours(false); });
            }}
          >
            <fieldset>
              <legend className="mb-1 text-sm font-medium">Weekly hours</legend>
              <p className="meta mb-4 text-sm">Customers can only be booked with {person.name} inside these hours.</p>
              <ul className="divide-y divide-line">
                {rows.map((row, weekday) => {
                  const update = (patch: Partial<DayRow>) =>
                    setRows(rows.map((r, i) => (i === weekday ? { ...r, ...patch } : r)));
                  const invalid = triedHours && badDays[weekday];
                  const errorId = `${person.id}-day-${weekday}-error`;
                  return (
                    <li key={DAYS[weekday]} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 py-3 sm:grid-cols-[7rem_auto_1fr] sm:py-2">
                      <span>{DAYS[weekday]}</span>
                      <label className="flex min-h-11 items-center gap-2 text-sm">
                        <input type="checkbox" className="size-4 accent-espresso" checked={row.working} onChange={(e) => update({ working: e.target.checked })} />
                        Working
                      </label>
                      {row.working ? (
                        <div className="col-span-2 flex items-center gap-2 sm:col-span-1">
                          <Input type="time" aria-label={`${DAYS[weekday]} start`} aria-invalid={invalid || undefined} aria-describedby={invalid ? errorId : undefined} value={row.start} step={900} onChange={(e) => update({ start: e.target.value })} className="h-10 min-w-0 flex-1 px-3 sm:w-40 sm:flex-none" />
                          <span className="meta">to</span>
                          <Input type="time" aria-label={`${DAYS[weekday]} finish`} aria-invalid={invalid || undefined} aria-describedby={invalid ? errorId : undefined} value={row.end} step={900} onChange={(e) => update({ end: e.target.value })} className="h-10 min-w-0 flex-1 px-3 sm:w-40 sm:flex-none" />
                        </div>
                      ) : (
                        <span className="meta col-span-2 text-sm sm:col-span-1">Day off</span>
                      )}
                      {invalid && (
                        <div className="col-span-2 sm:col-span-3 sm:pl-[calc(7rem+1rem)]">
                          <FieldError id={errorId} message="Finish time must be after start time." />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </fieldset>
            <InlineError message={hoursAction.error} />
            <div className="mt-5 flex items-center gap-4">
              <Button type="submit" size="sm" disabled={hoursAction.pending}>{hoursAction.pending ? "Saving…" : "Save hours"}</Button>
              <SaveStatus saved={saved === "hours" && !hoursDirty} dirty={hoursDirty} />
            </div>
          </form>

          {/* Whole days away */}
          <section className="bg-warm-white p-6" aria-labelledby={`${person.id}-off-heading`}>
            <h3 id={`${person.id}-off-heading`} className="text-sm font-medium">Days off</h3>
            <p className="meta mt-1 text-sm">Leave, training and other days {person.name} is away. No new work is given to them on these days.</p>
            <div className="mt-4">
              <DaySpans
                idPrefix={`off-${person.id}`}
                spans={person.time_off.map((o) => ({ ...o, text: o.note }))}
                onAdd={(input) => addTimeOff(person.id, input)}
                onRemove={removeTimeOff}
                textLabel="Note"
                textPlaceholder="Annual leave"
                empty="No days off coming up."
                addLabel="Add days off"
                affectedWho={`days ${person.name} is away`}
              />
            </div>
          </section>
        </div>
      )}
    </li>
  );
}

export function StaffEditor({
  staff,
  services,
  openTime,
  closeTime,
}: {
  staff: AdminStaff[];
  services: AdminService[];
  openTime: string;
  closeTime: string;
}) {
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [added, setAdded] = useState<string | null>(null);
  const add = useAdminAction();

  return (
    <>
      {staff.length === 0 ? (
        <p className="meta border-y border-line py-12 text-center">No staff yet. Add someone below, then give them services and hours.</p>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {staff.map((person) => (
            <StaffCard key={person.id} person={person} services={services} open={openTime} close={closeTime} />
          ))}
        </ul>
      )}

      <section className="mt-16">
        <h2 className="title">Add a staff member</h2>
        <p className="meta mt-1">After adding them, open Edit to choose their services and hours.</p>
        <form
          className="mt-6 grid gap-5 bg-warm-white p-6 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            const who = name.trim();
            add.run(() => addStaff({ name, role }), () => { setAdded(who); setName(""); setRole(""); });
          }}
        >
          <div>
            <Label htmlFor="new-staff-name">Name</Label>
            <Input id="new-staff-name" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div>
            <Label htmlFor="new-staff-role">Role</Label>
            <Input id="new-staff-role" value={role} onChange={(e) => setRole(e.target.value)} placeholder="Stylist" />
          </div>
          <Button type="submit" disabled={add.pending}>{add.pending ? "Adding…" : "Add"}</Button>
        </form>
        <InlineError message={add.error} />
        <p role="status" aria-live="polite" className="mt-3 text-sm">
          {add.saved && added && (
            <span className="pop text-success">Added {added}. Open Edit beside their name to choose services and hours.</span>
          )}
        </p>
      </section>
    </>
  );
}
