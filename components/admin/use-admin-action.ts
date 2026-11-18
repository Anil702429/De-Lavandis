"use client";

import { useState, useTransition } from "react";
import type { ActionResult } from "@/lib/admin-gate";

/** Runs a server action, tracking its pending state and any failure message. */
export function useAdminAction() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function run(action: () => Promise<ActionResult>, onSuccess?: () => void) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (result.ok) onSuccess?.();
        else setError(result.message);
      } catch {
        setError("That didn't reach the server. Check your connection and try again.");
      }
    });
  }

  return { pending, error, run, clearError: () => setError(null) };
}
