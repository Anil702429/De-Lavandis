// The visitor's address, for rate limits and the sign-in lockout.
//
// Behind Cloudflare (CLIENT_IP_HEADER=cf-connecting-ip) only Cloudflare's own header is
// trusted: Cloudflare sets it, and a visitor can't. X-Forwarded-For is not used there,
// because Cloudflare keeps whatever the visitor sent in it and adds the real address after.
//
// Otherwise (behind Caddy, which replaces X-Forwarded-For) the first X-Forwarded-For entry
// is used. Either way the app must only be reachable through that proxy (it listens on
// 127.0.0.1), or anyone could send these headers directly.

type HeaderSource = { get(name: string): string | null };

export function clientIp(headers: HeaderSource, trustedHeader = process.env.CLIENT_IP_HEADER) {
  const pick = (value: string | null | undefined) => (value ?? "").split(",")[0].trim().slice(0, 64);
  const name = (trustedHeader ?? "").trim().toLowerCase();
  if (name) return pick(headers.get(name)) || "unknown";
  return pick(headers.get("x-forwarded-for")) || pick(headers.get("x-real-ip")) || "local";
}
