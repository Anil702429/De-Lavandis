"use client";

import { useActionState } from "react";
import { login } from "@/app/admin/_actions/session";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function LoginForm({ salonName }: { salonName: string }) {
  const [state, action, pending] = useActionState(login, { error: null });

  return (
    <main className="flex min-h-dvh items-center justify-center bg-ivory px-5">
      <div className="w-full max-w-sm">
        <p className="font-display text-[2rem] leading-none">{salonName}</p>
        <h1 className="meta mt-2">Owner dashboard</h1>
        <form action={action} className="mt-10 bg-warm-white p-8">
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            autoFocus
            required
            aria-invalid={!!state.error}
            aria-describedby="password-error"
          />
          <p id="password-error" role="alert" className="mt-2 text-sm text-danger empty:hidden">
            {state.error}
          </p>
          <Button type="submit" disabled={pending} className="mt-6 w-full">
            {pending ? "Signing in…" : "Sign in"}
          </Button>
        </form>
      </div>
    </main>
  );
}
