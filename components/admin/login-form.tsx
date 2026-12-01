"use client";

import { useActionState } from "react";
import { login } from "@/app/admin/_actions/session";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function LoginForm({ salonName, noAccounts }: { salonName: string; noAccounts: boolean }) {
  const [state, action, pending] = useActionState(login, { error: null, email: "" });

  return (
    <main className="flex min-h-dvh items-center justify-center bg-ivory px-5">
      <div className="w-full max-w-sm">
        <p className="font-display text-[2rem] leading-none">{salonName}</p>
        <h1 className="meta mt-2">Owner dashboard</h1>
        {noAccounts ? (
          <div className="mt-10 border-l-2 border-champagne bg-warm-white p-6 text-sm">
            <p className="font-medium">No dashboard accounts yet.</p>
            <p className="meta mt-2">
              Create the first owner on the computer that runs the site, in the project folder:
            </p>
            <pre className="mt-3 overflow-x-auto rounded-[2px] bg-sand/60 px-3 py-2 text-xs">npm run admin:create</pre>
            <p className="meta mt-3">Then reload this page and sign in.</p>
          </div>
        ) : (
          <form action={action} className="mt-10 space-y-5 bg-warm-white p-8">
            <div>
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="username"
                defaultValue={state.email}
                autoFocus
                required
              />
            </div>
            <div>
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                aria-invalid={!!state.error}
                aria-describedby="password-error"
              />
              <p id="password-error" role="alert" className="mt-2 text-sm text-danger empty:hidden">
                {state.error}
              </p>
            </div>
            <Button type="submit" disabled={pending} className="w-full">
              {pending ? "Signing in…" : "Sign in"}
            </Button>
          </form>
        )}
      </div>
    </main>
  );
}
