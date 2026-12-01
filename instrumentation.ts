import type { Instrumentation } from "next";
import { safePath } from "./lib/log-safe";

// Every server error as one JSON line in the server's log, for the hosting's log viewer or a
// log alert to pick up. Customers' private booking links are blanked out, and the query
// string is never logged, so log access never gives anyone a way into a booking.

export const register = () => {};

export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  const path = safePath(request.path);
  const err = error as Error & { digest?: string };
  console.error(
    JSON.stringify({
      level: "error",
      type: "request_error",
      at: new Date().toISOString(),
      method: request.method,
      path,
      route: context.routePath,
      kind: context.routeType,
      message: (err?.message ?? String(error)).slice(0, 500),
      digest: err?.digest,
    }),
  );
};
