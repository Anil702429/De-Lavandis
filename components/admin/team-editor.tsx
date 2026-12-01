"use client";

import { useState } from "react";
import { addTeamMember, resetTeamPassword, signOutEverywhere, updateTeamMember } from "@/app/admin/_actions/team";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";
import { FieldError, InlineError, SaveStatus } from "./ui";
import { useAdminAction } from "./use-admin-action";

export type TeamMember = {
  id: string;
  name: string;
  email: string;
  role: "owner" | "staff";
  active: boolean;
  locked: boolean;
  last_login_at: string | null;
  sessions: number;
};

const MIN_PASSWORD = 10;
const lastSeen = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Kathmandu", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "Never signed in";

function MemberRow({ member, isYou }: { member: TeamMember; isYou: boolean }) {
  const update = useAdminAction();
  const reset = useAdminAction();
  const signOut = useAdminAction();
  const [resetting, setResetting] = useState(false);
  const [password, setPassword] = useState("");
  const [tried, setTried] = useState(false);
  const shortPassword = tried && password.length < MIN_PASSWORD;
  const [done, setDone] = useState<string | null>(null);

  return (
    <li className="py-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className={cn("min-w-0", !member.active && "opacity-55")}>
          <p className="text-lg">
            {member.name} {isYou && <span className="meta text-sm">(you)</span>}
          </p>
          <p className="meta break-all">{member.email}</p>
          <p className="meta mt-1 text-sm">
            {member.active ? (member.role === "owner" ? "Owner" : "Staff") : "Access turned off"}
            {member.locked && member.active && " · Locked after failed sign-ins"}
            {" · "}Last sign-in: {lastSeen(member.last_login_at)}
            {member.sessions > 0 && ` · Signed in on ${member.sessions} ${member.sessions === 1 ? "device" : "devices"}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {member.active && !isYou && (
            <Button
              variant="outline"
              size="sm"
              disabled={update.pending}
              onClick={() => update.run(() => updateTeamMember(member.id, { role: member.role === "owner" ? "staff" : "owner" }), () => setDone(member.role === "owner" ? "Now staff" : "Now an owner"))}
            >
              {member.role === "owner" ? "Make staff" : "Make owner"}
            </Button>
          )}
          {!isYou && (
            <Button
              variant="outline"
              size="sm"
              disabled={update.pending}
              onClick={() => update.run(() => updateTeamMember(member.id, { active: !member.active }), () => setDone(member.active ? "Access turned off" : "Access turned back on"))}
            >
              {member.active ? "Turn off access" : "Turn access back on"}
            </Button>
          )}
          {member.active && (
            <Button variant="outline" size="sm" aria-expanded={resetting} onClick={() => { setResetting(!resetting); setTried(false); setPassword(""); }}>
              {resetting ? "Close" : "Reset password"}
            </Button>
          )}
          {member.sessions > 0 && !isYou && (
            <Button variant="quiet" size="sm" disabled={signOut.pending} onClick={() => signOut.run(() => signOutEverywhere(member.id), () => setDone("Signed out everywhere"))}>
              Sign out everywhere
            </Button>
          )}
        </div>
      </div>
      <InlineError message={update.error ?? signOut.error} />
      <SaveStatus saved={(update.saved || signOut.saved) && !!done} savedText={done ?? "Saved"} className="mt-2 block" />

      {resetting && (
        <form
          noValidate
          className="rise mt-5 max-w-md bg-warm-white p-5"
          onSubmit={(e) => {
            e.preventDefault();
            setTried(true);
            if (password.length < MIN_PASSWORD) return;
            reset.run(() => resetTeamPassword(member.id, password), () => { setResetting(false); setPassword(""); setDone("Password reset. They've been signed out everywhere."); });
          }}
        >
          <Label htmlFor={`reset-${member.id}`}>New temporary password</Label>
          <Input
            id={`reset-${member.id}`}
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={shortPassword || undefined}
            aria-describedby={shortPassword ? `reset-${member.id}-error` : undefined}
          />
          <FieldError id={`reset-${member.id}-error`} message={shortPassword ? `Use at least ${MIN_PASSWORD} characters.` : null} />
          <p className="meta mt-2 text-sm">Give it to {isYou ? "yourself" : member.name} in person, and ask them to change it under Your account.</p>
          <InlineError message={reset.error} />
          <Button type="submit" size="sm" className="mt-4" disabled={reset.pending}>{reset.pending ? "Saving…" : "Set password"}</Button>
        </form>
      )}
      {reset.saved && done && <SaveStatus saved savedText={done} className="mt-2 block" />}
    </li>
  );
}

export function TeamEditor({ members, currentUserId }: { members: TeamMember[]; currentUserId: string }) {
  const empty = { name: "", email: "", role: "staff" as "owner" | "staff", password: "" };
  const [form, setForm] = useState(empty);
  const [tried, setTried] = useState(false);
  const [added, setAdded] = useState<string | null>(null);
  const add = useAdminAction();
  const problems = {
    name: form.name.trim().length < 2 ? "Enter a name." : null,
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()) ? null : "Enter a valid email address.",
    password: form.password.length < MIN_PASSWORD ? `Use at least ${MIN_PASSWORD} characters.` : null,
  };
  const show = (k: keyof typeof problems) => (tried ? problems[k] : null);
  const field = (k: "name" | "email" | "password") => ({
    id: `new-member-${k}`,
    value: form[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value }),
    "aria-invalid": show(k) ? true : undefined,
    "aria-describedby": show(k) ? `new-member-${k}-error` : undefined,
  });

  return (
    <>
      <ul className="divide-y divide-line border-y border-line">
        {members.map((m) => <MemberRow key={m.id} member={m} isYou={m.id === currentUserId} />)}
      </ul>

      <section className="mt-16">
        <h2 className="title">Add someone</h2>
        <p className="meta mt-1 max-w-[60ch]">
          Choose a temporary password and give it to them in person. They can change it after signing in, under Your account.
        </p>
        <form
          noValidate
          className="mt-6 grid gap-5 bg-warm-white p-6 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            setTried(true);
            if (Object.values(problems).some(Boolean)) return;
            const name = form.name.trim();
            add.run(() => addTeamMember(form), () => { setAdded(name); setForm(empty); setTried(false); });
          }}
        >
          <div>
            <Label htmlFor="new-member-name">Name</Label>
            <Input {...field("name")} autoComplete="off" />
            <FieldError id="new-member-name-error" message={show("name")} />
          </div>
          <div>
            <Label htmlFor="new-member-email">Email</Label>
            <Input {...field("email")} type="email" autoComplete="off" />
            <FieldError id="new-member-email-error" message={show("email")} />
          </div>
          <div>
            <Label htmlFor="new-member-role">Access</Label>
            <NativeSelect id="new-member-role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as "owner" | "staff" })}>
              <NativeSelectOption value="staff">Staff: overview and bookings</NativeSelectOption>
              <NativeSelectOption value="owner">Owner: everything</NativeSelectOption>
            </NativeSelect>
          </div>
          <div>
            <Label htmlFor="new-member-password">Temporary password</Label>
            <Input {...field("password")} type="password" autoComplete="new-password" />
            <FieldError id="new-member-password-error" message={show("password")} />
          </div>
          <div className="flex flex-wrap items-center gap-4 sm:col-span-2">
            <Button type="submit" disabled={add.pending}>{add.pending ? "Adding…" : "Add to the team"}</Button>
            <span role="status" aria-live="polite" className="text-sm">
              {add.saved && added && <span className="pop text-success">Added {added}.</span>}
            </span>
          </div>
          <div className="sm:col-span-2"><InlineError message={add.error} /></div>
        </form>
      </section>
    </>
  );
}
