import assert from "node:assert/strict";
import { test } from "node:test";
import { clientIp } from "../../lib/client-ip.ts";

const h = (values: Record<string, string>) => ({ get: (n: string) => values[n.toLowerCase()] ?? null });

test("behind Cloudflare, only CF-Connecting-IP counts, so a faked X-Forwarded-For can't dodge the limits", () => {
  // A visitor sends their own X-Forwarded-For; Cloudflare keeps it and adds the real address.
  const req = h({ "x-forwarded-for": "1.2.3.4, 203.0.113.9", "cf-connecting-ip": "203.0.113.9" });
  assert.equal(clientIp(req, "cf-connecting-ip"), "203.0.113.9");
  assert.equal(clientIp(h({ "x-forwarded-for": "1.2.3.4" }), "cf-connecting-ip"), "unknown");
});

test("behind Caddy (the default), the first X-Forwarded-For entry is the visitor", () => {
  assert.equal(clientIp(h({ "x-forwarded-for": "198.51.100.7, 10.0.0.1" }), ""), "198.51.100.7");
  assert.equal(clientIp(h({ "x-real-ip": "198.51.100.8" }), ""), "198.51.100.8");
  assert.equal(clientIp(h({}), ""), "local");
});
