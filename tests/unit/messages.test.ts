import assert from "node:assert/strict";
import { test } from "node:test";
import { maskPhone, renderMessage, when } from "../../lib/notify/messages.ts";

const base = {
  salonName: "De Lavandis",
  salonPhone: "981-8571406",
  reference: "DL-ABC123",
  date: "2026-12-03",
  time: "14:30",
  services: ["Haircut", "Facial"],
};

test("dates and times read naturally, in salon time", () => {
  assert.equal(when("2026-12-03", "14:30"), "Thu 3 Dec, 2:30 PM");
  assert.equal(when("2026-12-06", "11:00"), "Sun 6 Dec, 11 AM");
  assert.equal(when("2026-12-06", "12:00"), "Sun 6 Dec, 12 PM");
});

test("the confirmation carries the private link when there is one, otherwise the phone", () => {
  const link = "https://example.com/manage/" + "a".repeat(64);
  assert.equal(
    renderMessage("confirmation", { ...base, link }),
    `De Lavandis: you're booked for Haircut + Facial, Thu 3 Dec, 2:30 PM. Ref DL-ABC123. Change or cancel: ${link}`,
  );
  assert.match(renderMessage("confirmation", base), /To change it, call 981-8571406\.$/);
});

test("reminder, moved and cancelled messages", () => {
  assert.equal(
    renderMessage("reminder", base),
    "De Lavandis: a reminder of your Haircut + Facial, Thu 3 Dec, 2:30 PM. Ref DL-ABC123. To change it, call 981-8571406.",
  );
  assert.equal(renderMessage("moved", base), "De Lavandis: your booking DL-ABC123 has moved to Thu 3 Dec, 2:30 PM. Questions? Call 981-8571406.");
  assert.match(renderMessage("cancelled", { ...base, site: "https://example.com" }), /is cancelled\. Book again: https:\/\/example\.com\/book$/);
  assert.match(renderMessage("cancelled", base), /To book again, call 981-8571406\.$/);
});

test("long lists of treatments are summarised, so messages stay short", () => {
  const msg = renderMessage("reminder", { ...base, services: ["Haircut", "Facial", "Face Waxing", "Spa / Body Massage"] });
  assert.ok(msg.includes("Haircut + 3 more"), msg);
  assert.ok(msg.length <= 160, String(msg.length));
});

test("phone numbers are masked for logs, keeping the last 3 digits", () => {
  assert.equal(maskPhone("9812345678"), "•••••••678");
  assert.equal(maskPhone("+977 981-234-5678"), "+••• •••-•••-•678");
});
