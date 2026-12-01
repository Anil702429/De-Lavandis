// A sliding-window rate limiter kept in the server's memory. Enough for one server
// process (this app's setup). With several servers behind a load balancer, each keeps
// its own count, so limits become per-server; move this to the database or Redis then.

type Store = Map<string, number[]>;
const globals = globalThis as unknown as { __delavandisRateLimits?: Store };
const store: Store = (globals.__delavandisRateLimits ??= new Map());
const MAX_KEYS = 10_000;

/**
 * Records one attempt for `key` and says whether it is within `limit` attempts per
 * `windowMs`. Refused attempts are not counted, so waiting always frees a slot.
 */
export function allowAttempt(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  const recent = (store.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    store.set(key, recent);
    return false;
  }
  recent.push(now);
  store.set(key, recent);
  if (store.size > MAX_KEYS) {
    // Drop the oldest keys, so a flood of different addresses can't exhaust memory.
    for (const k of store.keys()) {
      store.delete(k);
      if (store.size <= MAX_KEYS * 0.9) break;
    }
  }
  return true;
}

/** For tests. */
export function resetRateLimits() {
  store.clear();
}
