"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { ActionResult } from "@/lib/admin-gate";

/**
 * Runs a server action, tracking its pending state, any failure message, and a
 * short-lived `saved` flag for confirmation feedback.
 */
export function useAdminAction() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  function run(action: () => Promise<ActionResult>, onSuccess?: () => void) {
    setError(null);
    setSaved(false);
    clearTimeout(timer.current);
    startTransition(async () => {
      try {
        const result = await action();
        if (result.ok) {
          onSuccess?.();
          setSaved(true);
          timer.current = setTimeout(() => setSaved(false), 5000);
        } else setError(result.message);
      } catch {
        setError("That didn't reach the server. Check your connection and try again.");
      }
    });
  }

  return { pending, error, saved, run, clearError: () => setError(null) };
}
