"use client";

import { useState } from "react";
import { changeOwnPassword } from "@/app/admin/_actions/team";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError, InlineError, SaveStatus } from "./ui";
import { useAdminAction } from "./use-admin-action";

const MIN_PASSWORD = 10;

export function AccountForm() {
  const empty = { current: "", next: "", confirm: "" };
  const [values, setValues] = useState(empty);
  const [tried, setTried] = useState(false);
  const save = useAdminAction();
  const problems = {
    current: values.current ? null : "Enter your current password.",
    next: values.next.length < MIN_PASSWORD ? `Use at least ${MIN_PASSWORD} characters.` : null,
    confirm: values.confirm === values.next ? null : "The two new passwords don't match.",
  };
  const show = (k: keyof typeof problems) => (tried ? problems[k] : null);
  const field = (k: keyof typeof empty, autoComplete: string) => ({
    id: `account-${k}`,
    type: "password",
    autoComplete,
    value: values[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setValues({ ...values, [k]: e.target.value }),
    "aria-invalid": show(k) ? true : undefined,
    "aria-describedby": show(k) ? `account-${k}-error` : undefined,
  });

  return (
    <form
      noValidate
      className="max-w-md space-y-5 bg-warm-white p-6"
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (Object.values(problems).some(Boolean)) return;
        save.run(() => changeOwnPassword(values.current, values.next), () => { setValues(empty); setTried(false); });
      }}
    >
      <h2 className="title">Change your password</h2>
      <div>
        <Label htmlFor="account-current">Current password</Label>
        <Input {...field("current", "current-password")} />
        <FieldError id="account-current-error" message={show("current")} />
      </div>
      <div>
        <Label htmlFor="account-next">New password</Label>
        <Input {...field("next", "new-password")} />
        <FieldError id="account-next-error" message={show("next")} />
      </div>
      <div>
        <Label htmlFor="account-confirm">New password again</Label>
        <Input {...field("confirm", "new-password")} />
        <FieldError id="account-confirm-error" message={show("confirm")} />
      </div>
      <InlineError message={save.error} />
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" disabled={save.pending}>{save.pending ? "Saving…" : "Change password"}</Button>
        <SaveStatus saved={save.saved} savedText="Password changed. Other devices have been signed out." />
      </div>
    </form>
  );
}
