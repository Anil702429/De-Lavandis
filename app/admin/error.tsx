"use client";

import { RotateCw } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

// Catches unexpected failures inside a dashboard page, keeping the shell and navigation usable.
export default function AdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div role="alert" className="max-w-prose border-l-2 border-danger bg-warm-white px-6 py-6">
      <h1 className="title">This page didn&apos;t load</h1>
      <p className="meta mt-2">
        Something went wrong while loading it. Your bookings and settings are not affected. Try again, or
        choose another section.
      </p>
      <Button variant="outline" size="sm" className="mt-5" onClick={reset}>
        <RotateCw className="size-4" strokeWidth={1.5} aria-hidden="true" /> Try again
      </Button>
    </div>
  );
}
