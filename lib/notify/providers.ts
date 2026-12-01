import "server-only";

import { maskPhone } from "./messages";

// Where text messages go. To connect a provider (an SMS gateway, or WhatsApp), add a
// sender here that calls its API, and choose it with NOTIFY_PROVIDER in .env.local. Keep
// the provider's key in .env.local too: it must never reach the browser.
//
// A sender returns ok with the provider's message id, or not ok with a short reason and
// whether trying again later could help (a timeout: yes; an invalid number: no).

export type SendResult = { ok: true; ref?: string } | { ok: false; error: string; retry: boolean };
export type Sender = { name: string; send: (to: string, body: string) => Promise<SendResult> };

/** Development only: writes each message to the server log instead of sending it. */
const logSender: Sender = {
  name: "Server log (development)",
  async send(to, body) {
    console.info(`[text message to ${maskPhone(to)}] ${body}`);
    return { ok: true, ref: `log-${Date.now()}` };
  },
};

const SENDERS: Record<string, Sender> = {
  log: logSender,
  // sparrow: sparrowSender,  ← example: add a provider here
};

/**
 * The configured sender, or null when none is connected. NOTIFY_PROVIDER picks one; in
 * development it defaults to the server log. In production nothing is sent until a real
 * provider is chosen, and the log sender is refused, so messages can't silently vanish.
 */
export function getSender(): Sender | null {
  const production = process.env.NODE_ENV === "production" && process.env.NOTIFY_ALLOW_LOG !== "1";
  const name = (process.env.NOTIFY_PROVIDER ?? (production ? "" : "log")).trim().toLowerCase();
  if (!name || (name === "log" && production)) return null;
  return SENDERS[name] ?? null;
}
