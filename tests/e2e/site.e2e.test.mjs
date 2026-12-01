// End-to-end: builds the app against a disposable test database, serves it, and drives
// the real pages in a browser (Edge on Windows, Chrome elsewhere; override with
// E2E_BROWSER_CHANNEL). Covers the public site, single and multi-service booking, a race
// for one slot, and the owner dashboard.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { addDays, DAY, nepalToday, nthWeekday, projectRoot, startTestDb } from "../support/test-db.mjs";

const require = createRequire(join(projectRoot, "package.json"));
const { chromium } = require("playwright-core");
const nextBin = require.resolve("next/dist/bin/next");

// Dashboard accounts, created through the real `npm run admin:create` script.
const OWNER = { email: "owner@example.com", name: "Test Owner", password: `owner-${randomBytes(8).toString("hex")}` };
const STAFF = { email: "staff@example.com", name: "Test Staff", password: `staff-${randomBytes(8).toString("hex")}` };
const CHANNEL = process.env.E2E_BROWSER_CHANNEL ?? (process.platform === "win32" ? "msedge" : "chrome");
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: "reduce" };
const DESKTOP = { viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" };

let db, server, browser, phone, base, anonDb, adminDb;
const CRON_SECRET = randomBytes(24).toString("hex");
// The current terms and privacy version, as the app records it with each online booking.
const POLICY_VERSION = readFileSync(join(projectRoot, "lib", "legal.ts"), "utf8").match(/POLICY_VERSION = "([0-9-]+)"/)[1];

const freePort = () => new Promise((resolve) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => resolve(port)); }); });
function run(args, env, { wait = true } = {}) {
  const child = spawn(process.execPath, [nextBin, ...args], { cwd: projectRoot, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => (out += d));
  if (!wait) return { child, output: () => out };
  return new Promise((resolve, reject) => child.on("exit", (code) => (code === 0 ? resolve(out) : reject(new Error(`next ${args[0]} failed:\n${out.slice(-3000)}`)))));
}
async function waitForHttp(url, ms = 60000) {
  const until = Date.now() + ms;
  for (;;) {
    try { if ((await fetch(url)).status < 500) return; } catch {}
    if (Date.now() > until) throw new Error(`server did not answer at ${url}`);
    await new Promise((r) => setTimeout(r, 500));
  }
}

/** Runs scripts/admin-create.mjs against the test database (never .env.local's). */
function adminCreate(args, password) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(projectRoot, "scripts", "admin-create.mjs"), ...args], {
      cwd: projectRoot,
      env: { ...process.env, DATABASE_URL_ADMIN: db.urls.admin, ADMIN_CREATE_PASSWORD: password },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("exit", (code) => (code === 0 ? resolve(out) : reject(new Error(out))));
  });
}

const fmt12 = (t) => { const [h, m] = t.split(":").map(Number); return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
const plus = (t, min) => { const [h, m] = t.split(":").map(Number); const x = h * 60 + m + min; return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`; };
const dateLabel = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).replace(",", "");
const slotsFor = (ids, date) => anonDb.query("select slot_time from available_slots_multi($1::text[], $2::date)", [ids, date]).then((r) => r.rows.map((x) => x.slot_time));
const noSideways = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
async function chooseDate(p, date) {
  await p.locator(`[role=radiogroup][aria-label=Date] button[aria-label^="${dateLabel(date)}"]`).click();
  await p.waitForFunction(() => !document.querySelector("[aria-busy=true]"), null, { timeout: 20000 });
}
const timeButton = (p, t) => p.locator("[role=radiogroup][aria-label=Time] button", { hasText: new RegExp(`^${fmt12(t)}$`) });
async function signIn(p, who = OWNER) {
  await p.goto(`${base}/admin`);
  // The browser context keeps the session cookie between tests.
  if (await p.locator("h1:has-text('Overview')").count()) return;
  await p.fill("#email", who.email);
  await p.fill("#password", who.password);
  await p.getByRole("button", { name: "Sign in" }).click();
  await p.waitForSelector("h1:has-text('Overview')");
}

// Mon/Thu/Fri, 3+ days out: every demo specialist works.
let target = addDays(nepalToday(), 3);
while (![1, 4, 5].includes(new Date(`${target}T00:00:00Z`).getUTCDay())) target = addDays(target, 1);
const multiDate = addDays(target, 7);

before(async () => {
  db = await startTestDb();
  [anonDb, adminDb] = await Promise.all([db.connect("anon"), db.connect("admin")]);
  // The booking rate limit has its own unit test; here it is raised so the suite's many
  // legitimate bookings from one address aren't throttled.
  // Text messages go to the server log (allowed in a production build for tests only).
  const env = {
    NEXT_DIST_DIR: ".next-test", BOOKING_RATE_LIMIT: "100", DATABASE_URL_PUBLIC: db.urls.anon, DATABASE_URL_ADMIN: db.urls.admin,
    NEXT_TELEMETRY_DISABLED: "1", NOTIFY_PROVIDER: "log", NOTIFY_ALLOW_LOG: "1", NOTIFY_CRON_SECRET: CRON_SECRET,
  };
  // `next build` with a custom distDir points next-env.d.ts at it; put the original back.
  const envDts = join(projectRoot, "next-env.d.ts");
  const savedEnvDts = existsSync(envDts) ? readFileSync(envDts, "utf8") : null;
  try {
    await run(["build"], env);
  } finally {
    if (savedEnvDts !== null) writeFileSync(envDts, savedEnvDts);
  }
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  server = run(["start", "-p", String(port), "-H", "127.0.0.1"], { ...env, SITE_URL: base }, { wait: false });
  await waitForHttp(`${base}/`);
  browser = await chromium.launch({ channel: CHANNEL, headless: true });
  phone = await browser.newContext(PHONE);
}, { timeout: 600000 });

after(async () => {
  await browser?.close();
  server?.child.kill();
  await Promise.all([anonDb, adminDb].map((c) => c?.end()));
  await db?.stop();
});

const page = async (ctx = phone) => ctx.newPage();

// ---- Public site -----------------------------------------------------------------------
test("public pages load from the database, one h1 each, no sideways scroll, no admin link", async () => {
  const p = await page();
  for (const path of ["/", "/services", "/about", "/gallery", "/contact", "/privacy", "/terms", "/book"]) {
    const res = await p.goto(base + path);
    assert.equal(res.status(), 200, path);
    assert.equal(await p.locator("h1").count(), 1, path);
    assert.ok(await noSideways(p), path);
  }
  await p.goto(base + "/");
  assert.equal(await p.locator("h1").innerText(), "Your beauty, our passion.");
  assert.equal(await p.locator('a[href*="/admin"]').count(), 0);
  await p.goto(base + "/services");
  const text = await p.locator("main").innerText();
  assert.ok(text.includes("NPR 500") && text.includes("30 min") && text.includes("1 hr"));
  await p.close();
});

// ---- Single-service booking -----------------------------------------------------------------
test("single-service booking from the service link", async () => {
  const p = await page();
  await p.goto(`${base}/book?service=haircut`);
  assert.ok(await p.locator('input[name=service][value=haircut]').isChecked());
  await p.getByRole("button", { name: "Confirm booking" }).click();
  const errors = (await p.locator(".text-danger").allInnerTexts()).join(" ");
  assert.ok(errors.includes("time") && errors.includes("name") && errors.includes("privacy policy"), errors);

  await chooseDate(p, target);
  const shown = await p.locator("[role=radiogroup][aria-label=Time] button").allInnerTexts();
  assert.deepEqual(shown, (await slotsFor(["haircut"], target)).map(fmt12));
  await timeButton(p, "12:00").click();
  await p.fill("#customer_name", "Maya Test");
  await p.fill("#customer_phone", "9812345678");
  await p.check("#consent");
  const aside = await p.locator("aside").innerText();
  assert.ok(aside.includes("Haircut") && aside.includes("12:00 PM – 12:30 PM") && aside.includes("NPR 500"), aside);
  await p.getByRole("button", { name: "Confirm booking" }).click();
  await p.waitForSelector("text=You're booked.");
  const conf = await p.locator("main").innerText();
  const ref = conf.match(/DL-[0-9A-F]{6}/)?.[0];
  assert.ok(ref, conf.slice(0, 200));
  const [download] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: "Add to calendar" }).click()]);
  assert.ok(download.suggestedFilename().endsWith(".ics"));
  const row = (await adminDb.query("select a.status, a.price_npr, a.consent_version, i.staff_id from appointments a join appointment_items i on i.appointment_id = a.id where a.reference = $1", [ref])).rows[0];
  assert.deepEqual([row.status, row.price_npr, !!row.staff_id], ["confirmed", 500, true]);
  assert.equal(row.consent_version, POLICY_VERSION, "the booking records the terms version agreed to");
  await p.close();
});

// ---- Privacy, terms and consent ------------------------------------------------------------
test("privacy policy and terms are linked from every page and from the booking form", async () => {
  const p = await page();
  await p.goto(base + "/");
  assert.equal(await p.locator('footer a[href="/privacy"]').count(), 1);
  assert.equal(await p.locator('footer a[href="/terms"]').count(), 1);
  await p.goto(base + "/privacy");
  const privacy = await p.locator("main").innerText();
  assert.ok(privacy.includes("What we collect") && privacy.includes("Your rights"), privacy.slice(0, 200));
  assert.equal(await p.locator("[data-policy-version]").getAttribute("data-policy-version"), POLICY_VERSION);
  await p.goto(base + "/terms");
  const terms = await p.locator("main").innerText();
  // Built from the live settings: the change cutoff (2 hours) and per-number limit (3).
  assert.ok(terms.includes("up to 2 hours before it starts") && terms.includes("up to 3 upcoming online bookings"), terms.slice(0, 400));
  await p.goto(`${base}/book?service=haircut`);
  for (const href of ["/terms", "/privacy"]) {
    assert.equal(await p.locator(`label[for=consent] a[href="${href}"]`).getAttribute("target"), "_blank", href);
  }
  await p.close();
});

test("without ticking the agreement the form explains why, and nothing is booked", async () => {
  const p = await page();
  await p.goto(`${base}/book?service=haircut`);
  await chooseDate(p, target);
  const free = (await slotsFor(["haircut"], target))[0];
  await timeButton(p, free).click();
  await p.fill("#customer_name", "No Consent");
  await p.fill("#customer_phone", "9844445555");
  await p.getByRole("button", { name: "Confirm booking" }).click();
  await p.waitForSelector("#consent-error:not(:empty)");
  assert.equal(await p.locator("#consent").getAttribute("aria-invalid"), "true");
  await p.close();
  const n = (await adminDb.query("select count(*)::int n from appointments where customer_name = 'No Consent'")).rows[0].n;
  assert.equal(n, 0);
});

// ---- Spam protection -------------------------------------------------------------------------
test("a filled-in hidden field (honeypot) is refused and nothing is booked", async () => {
  const p = await page();
  await p.goto(`${base}/book?service=haircut`);
  await chooseDate(p, target);
  const t = (await slotsFor(["haircut"], target)).at(-1);
  await timeButton(p, t).click();
  await p.fill("#customer_name", "Honeypot Bot");
  await p.fill("#customer_phone", "9822223333");
  await p.check("#consent");
  await p.locator("#website").fill("https://spam.example", { force: true });
  await p.getByRole("button", { name: "Confirm booking" }).click();
  await p.getByText("The booking didn't go through").waitFor({ timeout: 15000 });
  assert.equal((await adminDb.query("select count(*)::int n from appointments where customer_name = 'Honeypot Bot'")).rows[0].n, 0);
  await p.close();
});

test("at the per-number limit the customer is asked to call, and nothing is booked", async () => {
  await adminDb.query("update settings set max_upcoming_per_phone = 1 where id = 1");
  try {
    const p = await page();
    await p.goto(`${base}/book?service=haircut`);
    await chooseDate(p, target);
    await timeButton(p, (await slotsFor(["haircut"], target)).at(-1)).click();
    await p.fill("#customer_name", "Maya Again");
    await p.fill("#customer_phone", "98123 45678"); // Maya's number, written differently
    await p.check("#consent");
    await p.getByRole("button", { name: "Confirm booking" }).click();
    await p.getByText("Please call the salon to book more").waitFor({ timeout: 15000 });
    assert.equal((await adminDb.query("select count(*)::int n from appointments where customer_name = 'Maya Again'")).rows[0].n, 0);
    await p.close();
  } finally {
    await adminDb.query("update settings set max_upcoming_per_phone = 3 where id = 1");
  }
});

// ---- Multi-service booking ------------------------------------------------------------------
let multiRef, multiTime;
test("multi-service booking: choose, remove, totals, times for the whole sequence, confirmation", async () => {
  const p = await page();
  await p.goto(`${base}/book?service=haircut`);
  await p.locator('label:has(input[name=service][value="face-waxing"])').click();
  await p.locator('label:has(input[name=service][value="facial"])').click();
  assert.equal(await p.locator("input[name=service]:checked").count(), 3);
  assert.equal((await p.locator('label:has(input[value="facial"]) span[aria-hidden]').first().innerText()).trim(), "3");
  let aside = await p.locator("aside").innerText();
  assert.ok(/Haircut[\s\S]*Face Waxing[\s\S]*Facial/.test(aside) && aside.includes("2 hr") && aside.includes("NPR 2,800"), aside);
  await p.getByRole("button", { name: "Remove Face Waxing" }).click();
  aside = await p.locator("aside").innerText();
  assert.ok(!aside.includes("Face Waxing") && aside.includes("1 hr 30 min") && aside.includes("NPR 2,000"), aside);

  await chooseDate(p, multiDate);
  const fromDb = await slotsFor(["haircut", "facial"], multiDate);
  assert.deepEqual(await p.locator("[role=radiogroup][aria-label=Time] button").allInnerTexts(), fromDb.map(fmt12));
  multiTime = fromDb[Math.min(2, fromDb.length - 1)];
  await timeButton(p, multiTime).click();
  await p.fill("#customer_name", "Multi Visitor");
  await p.fill("#customer_phone", "9811112222");
  await p.check("#consent");
  assert.ok((await p.locator("aside").innerText()).includes(`${fmt12(multiTime)} – ${fmt12(plus(multiTime, 90))}`));
  await p.getByRole("button", { name: "Confirm booking" }).click();
  await p.waitForSelector("text=You're booked.");
  const conf = await p.locator("main").innerText();
  multiRef = conf.match(/DL-[0-9A-F]{6}/)?.[0];
  assert.equal((conf.match(/DL-[0-9A-F]{6}/g) ?? []).length, 1);
  const items = (await adminDb.query(`select sv.name as service, st.name as staff,
      to_char(i.starts_at at time zone 'Asia/Kathmandu', 'HH24:MI') as s, to_char(i.ends_at at time zone 'Asia/Kathmandu', 'HH24:MI') as e
    from appointments a join appointment_items i on i.appointment_id = a.id join services sv on sv.id = i.service_id join staff st on st.id = i.staff_id
    where a.reference = $1 order by i.position`, [multiRef])).rows;
  assert.equal(items.length, 2);
  assert.equal(items[0].s, multiTime);
  assert.equal(items[0].e, items[1].s);
  for (const i of items) {
    assert.ok(conf.includes(`${i.service} with ${i.staff}`), `${i.service} with ${i.staff}`);
    assert.ok(conf.includes(`${fmt12(i.s)} – ${fmt12(i.e)}`));
  }
  await p.close();
});

// ---- Race for one slot ----------------------------------------------------------------------
test("two customers confirming the last lash slot at once: exactly one is booked", async () => {
  // Pooja is the only lash specialist, so each lash time can be booked once.
  const lashTime = (await slotsFor(["eye-lash-extensions"], target))[0];
  assert.ok(lashTime, "no free lash time on the target date");
  const [a, b] = [await page(), await page()];
  for (const [p, name] of [[a, "First Customer"], [b, "Second Customer"]]) {
    await p.goto(`${base}/book?service=eye-lash-extensions`);
    await chooseDate(p, target);
    await timeButton(p, lashTime).click();
    await p.fill("#customer_name", name);
    await p.fill("#customer_phone", "9800001111");
    await p.check("#consent");
  }
  await Promise.all([a, b].map((p) => p.getByRole("button", { name: "Confirm booking" }).click()));
  await Promise.all([a, b].map((p) => p.waitForFunction(() => document.body.innerText.includes("You're booked.") || document.body.innerText.includes("just been taken"), null, { timeout: 20000 })));
  const results = await Promise.all([a, b].map(async (p) => ((await p.locator("text=You're booked.").count()) > 0 ? "booked" : (await p.locator("[role=alert]").allInnerTexts()).join(" "))));
  assert.equal(results.filter((r) => r === "booked").length, 1, JSON.stringify(results));
  assert.ok(results.some((r) => r.includes("just been taken")));
  await a.close(); await b.close();
});

// ---- Dashboard -----------------------------------------------------------------------------
test("before any account exists, the sign-in page explains how to create the first owner", async () => {
  await phone.clearCookies();
  const p = await page();
  await p.goto(`${base}/admin`);
  const text = await p.locator("main").innerText();
  assert.ok(text.includes("No dashboard accounts yet") && text.includes("npm run admin:create"), text);
  assert.equal(await p.locator("#password").count(), 0);
  await p.close();
});

test("npm run admin:create creates the owner and a staff account; duplicates are refused", async () => {
  assert.match(await adminCreate(["--email", OWNER.email, "--name", OWNER.name, "--role", "owner"], OWNER.password), /Created owner account/);
  assert.match(await adminCreate(["--email", STAFF.email, "--name", STAFF.name, "--role", "staff"], STAFF.password), /Created staff account/);
  await assert.rejects(adminCreate(["--email", OWNER.email, "--name", "Again"], OWNER.password), /already has an account/);
  const rows = (await adminDb.query("select email, role, password_hash from admin_users order by email")).rows;
  assert.deepEqual(rows.map((r) => [r.email, r.role]), [[OWNER.email, "owner"], [STAFF.email, "staff"]]);
  assert.ok(rows.every((r) => r.password_hash.startsWith("scrypt$") && !r.password_hash.includes(OWNER.password)));
});

test("dashboard sign-in: wrong password refused, right one opens the overview", async () => {
  await phone.clearCookies();
  const p = await page();
  await p.goto(`${base}/admin`);
  await p.fill("#email", OWNER.email);
  await p.fill("#password", "wrong-password");
  await p.getByRole("button", { name: "Sign in" }).click();
  await p.waitForSelector("#password-error:not(:empty)");
  await signIn(p);
  const text = await p.locator("main").innerText();
  assert.ok(text.includes("Today's schedule") && text.includes("Booked value this month"));
  const tabs = await p.locator('nav[aria-label="Dashboard"] a').evaluateAll((as) => as.map((a) => { const r = a.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }));
  assert.deepEqual(tabs, [true, true, true, true, true, true]);
  for (const route of ["/admin", "/admin/bookings", "/admin/bookings?view=past", "/admin/calendar", "/admin/bookings/new", "/admin/services", "/admin/staff", "/admin/settings"]) {
    await p.goto(base + route);
    assert.ok(await noSideways(p), route);
  }
  await p.close();
});

test("dashboard: multi-service booking shown as one, cancelled as a whole, time released", async () => {
  const p = await page();
  await signIn(p);
  await p.goto(`${base}/admin/bookings`);
  await p.fill("#appointment-search", multiRef);
  const card = p.locator("li", { hasText: multiRef }).first();
  const text = await card.innerText();
  assert.ok(text.includes("Haircut") && text.includes("Facial") && (text.match(/ with /g) ?? []).length === 2 && text.includes("2 services"), text);
  await card.getByRole("button", { name: /^Cancel/ }).click();
  assert.ok((await card.innerText()).includes("all 2 of its services"));
  await card.getByRole("button", { name: /^Yes, cancel/ }).click();
  await card.getByText("The time is free again").waitFor({ timeout: 15000 });
  const statuses = (await adminDb.query("select i.status from appointments a join appointment_items i on i.appointment_id = a.id where a.reference = $1", [multiRef])).rows.map((r) => r.status);
  assert.deepEqual(statuses, ["cancelled", "cancelled"]);
  assert.ok((await slotsFor(["haircut", "facial"], multiDate)).includes(multiTime));
  await p.close();
});

test("dashboard: mark completed and undo, with on-screen confirmation", async () => {
  const p = await page();
  await signIn(p);
  await p.goto(`${base}/admin/bookings`);
  await p.fill("#appointment-search", "Maya Test");
  const row = () => p.locator("li", { hasText: "Maya Test" }).first();
  await row().getByRole("button", { name: "Completed" }).click();
  await row().getByText("Marked completed").waitFor({ timeout: 15000 });
  await row().getByRole("button", { name: "Undo" }).click();
  await row().getByText("Back to confirmed").waitFor({ timeout: 15000 });
  await row().getByRole("button", { name: /^Cancel/ }).click();
  await row().getByRole("button", { name: "Keep it" }).click();
  assert.ok((await row().innerText()).includes("Confirmed"));
  await p.close();
});

test("dashboard: service validation, and a price change reaches the public site", async () => {
  const p = await page();
  await signIn(p);
  await p.goto(`${base}/admin/services`);
  const facial = p.locator("li", { hasText: "Facial" }).filter({ hasNotText: "Face Waxing" }).first();
  await facial.getByRole("button", { name: "Edit" }).click();
  await p.fill("#svc-facial-duration", "50");
  await p.getByRole("button", { name: "Save changes" }).click();
  assert.match(await p.locator("#svc-facial-duration-error").innerText(), /steps of 15/);
  await p.fill("#svc-facial-duration", "60");
  await p.fill("#svc-facial-price", "1650");
  await p.getByRole("button", { name: "Save changes" }).click();
  await facial.getByText("Saved", { exact: true }).waitFor({ timeout: 15000 });
  await p.goto(`${base}/services`);
  assert.ok((await p.locator("main").innerText()).includes("NPR 1,650"));
  await adminDb.query("update services set price_npr = 1500 where id = 'facial'");
  await p.close();
});

test("dashboard: staff hours validation, adding staff flags missing setup", async () => {
  const p = await page();
  await signIn(p);
  await p.goto(`${base}/admin/staff`);
  const rohan = p.locator("ul > li", { hasText: "Rohan" }).first();
  await rohan.getByRole("button", { name: "Edit" }).click();
  await rohan.locator('input[aria-label="Monday finish"]').fill("09:00");
  await rohan.getByRole("button", { name: "Save hours" }).click();
  assert.ok((await rohan.innerText()).includes("Finish time must be after start time"));
  await p.fill("#new-staff-name", "Kabita");
  await p.fill("#new-staff-role", "Nail technician");
  await p.getByRole("button", { name: "Add", exact: true }).click();
  await p.getByText("Added Kabita").waitFor({ timeout: 15000 });
  assert.ok((await p.locator("ul > li", { hasText: "Kabita" }).first().innerText()).includes("Can't be booked yet"));
  await p.close();
});

test("dashboard: settings validation; pausing bookings stops the site and the database", async () => {
  const p = await page();
  await signIn(p);
  await p.goto(`${base}/admin/settings`);
  const closes = await p.inputValue("#close_time");
  await p.fill("#close_time", "09:00");
  await p.getByRole("button", { name: "Save settings" }).click();
  assert.match(await p.locator("#close_time-error").innerText(), /after opening/);
  await p.fill("#close_time", closes);
  await p.getByRole("switch", { name: "Accepting online bookings" }).click();
  await p.getByText("Online booking is paused.").waitFor({ timeout: 15000 });
  await p.goto(`${base}/book`);
  assert.ok((await p.locator("main").innerText()).includes("aren't taking online bookings"));
  const refused = await anonDb.query("select book_appointment('haircut', $1::date, '14:00', 'Direct Call', '9800000000')", [target]).then(() => "booked", (e) => e.message);
  assert.equal(refused, "not_accepting");
  await p.goto(`${base}/admin/settings`);
  await p.getByRole("switch", { name: "Accepting online bookings" }).click();
  await p.getByText("Online booking is open again.").waitFor({ timeout: 15000 });
  await p.getByRole("button", { name: "Sign out" }).first().click();
  await p.waitForSelector("#password");
  await p.close();
});

// ---- Closures, days off and buffer time ----------------------------------------------------
test("closed days: the owner closes a day, the calendar shows it, the dashboard lists who to call", async () => {
  const closeDay = addDays(target, 2);
  const free = (await slotsFor(["haircut"], closeDay))[0];
  await anonDb.query("select book_appointment_multi(array['haircut'], $1::date, $2, 'Closure Customer', '9855556666')", [closeDay, free]);
  const p = await page();
  await signIn(p);
  await p.goto(`${base}/admin/settings`);
  await p.fill("#closure-from", closeDay);
  await p.fill("#closure-text", "Tihar");
  await p.getByRole("button", { name: "Add closed days" }).click();
  const row = p.locator(`[data-span="${closeDay}..${closeDay}"]`);
  await row.waitFor({ timeout: 15000 });
  assert.ok((await row.innerText()).includes("Tihar"));
  assert.ok((await row.locator("[data-affected]").innerText()).includes("Closure Customer"));
  assert.deepEqual(await slotsFor(["haircut"], closeDay), []);

  const site = await page();
  await site.goto(`${base}/book?service=haircut`);
  const day = site.locator(`[role=radiogroup][aria-label=Date] button[aria-label^="${dateLabel(closeDay)}"]`);
  assert.equal(await day.isDisabled(), true);
  assert.match(await day.getAttribute("aria-label"), /closed for Tihar/);
  assert.ok((await site.locator("[data-closures]").innerText()).includes("Tihar"));
  await site.close();

  await row.getByRole("button", { name: "Remove" }).click();
  await row.waitFor({ state: "detached", timeout: 15000 });
  assert.ok((await slotsFor(["haircut"], closeDay)).length > 0);
  await p.close();
});

test("days off and buffer time are set from the dashboard and change what customers are offered", async () => {
  const POOJA = "00000000-0000-4000-8000-000000000003";
  let offDay = addDays(target, 3);
  while (new Date(`${offDay}T00:00:00Z`).getUTCDay() === DAY.TUE) offDay = addDays(offDay, 1); // Pooja's weekly day off
  assert.ok((await slotsFor(["eye-lash-extensions"], offDay)).length > 0);
  const p = await page();
  await signIn(p);
  await p.goto(`${base}/admin/staff`);
  const card = p.locator("li", { has: p.getByText("Skin & lash specialist") }).first();
  await card.getByRole("button", { name: "Edit" }).click();
  await p.fill(`#off-${POOJA}-from`, offDay);
  await p.fill(`#off-${POOJA}-text`, "Training");
  await p.getByRole("button", { name: "Add days off" }).click();
  const row = card.locator(`[data-span="${offDay}..${offDay}"]`);
  await row.waitFor({ timeout: 15000 });
  assert.deepEqual(await slotsFor(["eye-lash-extensions"], offDay), [], "the only lash specialist is away");
  await row.getByRole("button", { name: "Remove" }).click();
  await row.waitFor({ state: "detached", timeout: 15000 });
  assert.ok((await slotsFor(["eye-lash-extensions"], offDay)).length > 0);

  await p.goto(`${base}/admin/services`);
  const svc = p.locator("li", { has: p.getByText("Eye Lash Extensions", { exact: true }) }).first();
  await svc.getByRole("button", { name: "Edit" }).click();
  await p.fill("#svc-eye-lash-extensions-buffer", "17");
  await p.getByRole("button", { name: "Save changes" }).click();
  assert.match(await p.locator("#svc-eye-lash-extensions-buffer-error").innerText(), /steps of 5/);
  await p.fill("#svc-eye-lash-extensions-buffer", "15");
  await p.getByRole("button", { name: "Save changes" }).click();
  await svc.getByText("+ 15 min buffer").waitFor({ timeout: 15000 });
  assert.equal((await adminDb.query("select buffer_min from services where id = 'eye-lash-extensions'")).rows[0].buffer_min, 15);
  await adminDb.query("update services set buffer_min = 0 where id = 'eye-lash-extensions'");
  await p.close();
});

// ---- Walk-ins and moving bookings ----------------------------------------------------------
test("dashboard: a phone booking is made from the New booking page, with a link for the customer", async () => {
  const day = addDays(target, 4);
  const p = await page();
  await signIn(p);
  await p.goto(`${base}/admin/bookings`);
  await p.getByRole("link", { name: "New booking" }).click();
  await p.waitForSelector("h1:has-text('New booking')");
  await p.getByRole("button", { name: "Book" }).click();
  assert.ok((await p.locator("main").innerText()).includes("Choose at least one treatment"));
  await p.getByLabel(/^Haircut/).check();
  await p.fill("#salon-date", day);
  const free = (await adminDb.query("select slot_time from admin_slots(array['haircut'], $1::date)", [day])).rows.map((r) => r.slot_time);
  await p.locator("[role=radiogroup][aria-label=Time] button", { hasText: new RegExp(`^${fmt12(free[0])}$`) }).click();
  await p.getByLabel("By phone").check();
  await p.fill("#salon-name", "Phone Caller");
  await p.fill("#salon-phone", "9866667777");
  await p.getByRole("button", { name: `Book for ${fmt12(free[0])}` }).click();
  const done = p.locator("[data-salon-confirmation]");
  await done.waitFor({ timeout: 15000 });
  const ref = (await done.innerText()).match(/DL-[0-9A-F]{6}/)?.[0];
  assert.ok(ref);
  assert.match(await done.locator("[data-manage-link]").innerText(), /\/manage\/[0-9a-f]{64}$/);
  const row = (await adminDb.query("select source, consent_version from appointments where reference = $1", [ref])).rows[0];
  assert.deepEqual([row.source, row.consent_version], ["phone", null]);
  await p.goto(`${base}/admin/bookings?q=${ref}`);
  const card = p.locator("li", { hasText: ref }).first();
  assert.ok((await card.innerText()).includes("By phone"));
  await p.close();
});

test("dashboard: Move gives a booking a new time in place, offering its own current time", async () => {
  const day = addDays(target, 5);
  const from = (await slotsFor(["haircut"], day))[0];
  const made = (await anonDb.query("select book_appointment_multi(array['haircut'], $1::date, $2, 'Move Me', '9877778888') as r", [day, from])).rows[0].r;
  const p = await page();
  await signIn(p);
  await p.goto(`${base}/admin/bookings`);
  await p.fill("#appointment-search", made.reference);
  await p.waitForURL(new RegExp(`q=${made.reference}`));
  const card = p.locator("li", { hasText: made.reference }).first();
  await card.getByRole("button", { name: /^Move/ }).click();
  const panel = card.locator("[data-move-panel]");
  await panel.locator("[role=radiogroup][aria-label='New time'] button").first().waitFor({ timeout: 15000 });
  const offered = await panel.locator("[role=radiogroup][aria-label='New time'] button").allInnerTexts();
  assert.ok(offered.includes(fmt12(from)), "its own time is offered");
  const to = offered.find((t) => t !== fmt12(from));
  await panel.getByRole("radio", { name: to }).click();
  await panel.getByRole("button", { name: `Move to ${to}` }).click();
  await card.getByText(`Moved to ${to}`).waitFor({ timeout: 15000 });
  const row = (await adminDb.query("select status, to_char(starts_at at time zone 'Asia/Kathmandu', 'HH24:MI') t from appointments where reference = $1", [made.reference])).rows[0];
  assert.equal(row.status, "confirmed");
  assert.equal(fmt12(row.t), to);
  // The customer's link still works and shows the new time.
  assert.equal((await anonDb.query("select manage_booking_get($1) as b", [made.manage_token])).rows[0].b.time, row.t);
  await p.close();
});

// ---- Counts, pages and the calendar -----------------------------------------------------------
test("bookings: status counts, 50 to a page, and search reaches every page", async () => {
  // Enough salon bookings to need a second page.
  const made = [];
  for (let d = 20; made.length < 60 && d < 40; d++) {
    const day = addDays(nepalToday(), d);
    for (const t of (await adminDb.query("select slot_time from admin_slots(array['haircut'], $1::date)", [day])).rows.map((r) => r.slot_time)) {
      if (made.length >= 60) break;
      const r = await adminDb.query("select admin_book_appointment(array['haircut'], $1::date, $2, $3, $4, 'phone') as r", [day, t, `Paging Guest ${made.length}`, `97${String(10000000 + made.length)}`]).then((x) => x.rows[0].r, () => null);
      if (r) made.push(r.reference);
    }
  }
  assert.ok(made.length >= 55, String(made.length));
  const range = await adminDb.query(
    `select status, count(*)::int n from appointments
      where starts_at >= (now() at time zone 'Asia/Kathmandu')::date at time zone 'Asia/Kathmandu'
        and starts_at < ((now() at time zone 'Asia/Kathmandu')::date + 91) at time zone 'Asia/Kathmandu' group by 1`);
  const expected = Object.fromEntries(range.rows.map((r) => [r.status, r.n]));
  const all = range.rows.reduce((n, r) => n + r.n, 0);

  const p = await page();
  await signIn(p);
  await p.goto(`${base}/admin/bookings`);
  const chip = async (name) => (await p.locator(`[data-status-count="${name}"]`).innerText()).replace(/\D+/g, " ").trim();
  assert.equal(await chip("all"), String(all));
  assert.equal(await chip("confirmed"), String(expected.confirmed ?? 0));
  assert.equal(await chip("cancelled"), String(expected.cancelled ?? 0));
  const pager = p.locator("[data-pagination]");
  assert.match(await pager.innerText(), new RegExp(`1–50 of ${all}`));
  await pager.getByRole("link", { name: "Later" }).click();
  await p.waitForURL(/page=2/);
  assert.match(await p.locator("[data-pagination]").innerText(), /51–/);

  // The last booking is on a later page; searching finds it from page 1.
  await p.goto(`${base}/admin/bookings`);
  const last = made.at(-1);
  assert.equal(await p.locator("li", { hasText: last }).count(), 0);
  await p.fill("#appointment-search", last);
  await p.locator("li", { hasText: last }).first().waitFor({ timeout: 15000 });
  await p.waitForURL(new RegExp(`q=${last}`));
  assert.match(await p.locator("[role=status]", { hasText: "match" }).innerText(), /1 booking match/);
  // Searching by phone digits works too.
  await p.goto(`${base}/admin/bookings?q=${encodeURIComponent("97 1000 0000")}`);
  assert.ok((await p.locator("main").innerText()).includes("Paging Guest 0"));
  // A reference-like search doesn't match phone numbers that happen to contain its digits.
  await p.goto(`${base}/admin/bookings?q=XX-100`);
  assert.ok((await p.locator("main").innerText()).includes("No bookings match"));
  await p.close();
});

test("calendar: each specialist's treatments, buffers, days off and closed days", async () => {
  const day = addDays(target, 6);
  const lash = (await slotsFor(["eye-lash-extensions"], day))[0];
  await adminDb.query("update services set buffer_min = 15 where id = 'eye-lash-extensions'");
  const r = (await anonDb.query("select book_appointment_multi(array['eye-lash-extensions'], $1::date, $2, 'Calendar Guest', '9888899999') as r", [day, lash])).rows[0].r;
  await adminDb.query("update services set buffer_min = 0 where id = 'eye-lash-extensions'");
  const p = await page();
  await signIn(p);
  await p.goto(`${base}/admin`);
  await p.getByRole("link", { name: "Calendar" }).click();
  await p.waitForSelector("h1:has-text('Calendar')");
  await p.goto(`${base}/admin/calendar?date=${day}`);
  const block = p.locator(`[data-column="Pooja"] [data-block="${r.reference}"]`);
  assert.match(await block.getAttribute("aria-label"), new RegExp(`Eye Lash Extensions for Calendar Guest, ${r.reference}, Confirmed`));
  assert.equal(await p.locator('[data-column="Pooja"] [title="Buffer time"]').count(), 1);
  assert.ok(await noSideways(p));

  await adminDb.query("insert into staff_time_off (staff_id, starts_on, ends_on, note) values ('00000000-0000-4000-8000-000000000001', $1, $1, 'Wedding')", [day]);
  await adminDb.query("insert into salon_closures (starts_on, ends_on, reason) values ($1, $1, 'Holi')", [day]);
  try {
    await p.reload();
    assert.ok((await p.locator("[data-calendar]").innerText()).includes("Away · Wedding"));
    assert.ok((await p.locator("[data-calendar-closed]").innerText()).includes("Holi"));
  } finally {
    await adminDb.query("delete from staff_time_off where note = 'Wedding'");
    await adminDb.query("delete from salon_closures where reason = 'Holi'");
  }
  await p.getByRole("link", { name: "Next day" }).click();
  await p.waitForURL(new RegExp(`date=${addDays(day, 1)}`));
  await block.waitFor({ state: "detached" });
  await p.close();
});

// ---- Text messages ----------------------------------------------------------------------------
test("text messages: the owner turns them on; a booking's confirmation is sent with its link; the log shows it", async () => {
  const p = await page();
  await signIn(p);
  await p.goto(`${base}/admin/settings`);
  const panel = p.locator("[data-messages]");
  assert.match(await panel.locator("[data-provider]").innerText(), /Server log/);
  await panel.getByRole("switch", { name: "Send text messages" }).click();
  await panel.getByText("Text messages are on").waitFor({ timeout: 15000 });

  // A customer books online.
  const day = addDays(target, 8);
  const time = (await slotsFor(["haircut"], day))[0];
  const site = await page();
  await site.goto(`${base}/book?service=haircut`);
  await chooseDate(site, day);
  await timeButton(site, time).click();
  await site.fill("#customer_name", "Texted Guest");
  await site.fill("#customer_phone", "9812121212");
  await site.check("#consent");
  await site.getByRole("button", { name: "Confirm booking" }).click();
  await site.waitForSelector("text=You're booked.");
  const ref = (await site.locator("main").innerText()).match(/DL-[0-9A-F]{6}/)[0];
  const link = await site.locator("[data-manage-link]").getAttribute("href");
  await site.close();

  // Sent straight after the booking, in the background.
  const sentRow = async () => (await adminDb.query(
    `select n.kind, n.status, n.link_token from notifications n join appointments a on a.id = n.appointment_id
      where a.reference = $1 and n.kind = 'confirmation'`, [ref])).rows[0];
  for (let i = 0; i < 40 && (await sentRow())?.status !== "sent"; i++) await new Promise((r) => setTimeout(r, 250));
  const row = await sentRow();
  assert.equal(row?.status, "sent");
  assert.equal(row.link_token, null, "the link is erased once sent");
  const logged = server.output().split("\n").find((l) => l.includes("[text message to") && l.includes(ref));
  assert.ok(logged, "the message reached the sender");
  assert.ok(logged.includes("•••••••212") && !logged.includes("9812121212"), "the number is masked in logs");
  assert.ok(logged.includes(link), "the confirmation carries the customer's link");

  await p.reload();
  const log = p.locator("[data-message-log]");
  assert.ok((await log.innerText()).includes(ref));

  // The reminder waits for its time; the scheduled run is protected by a secret.
  assert.equal((await fetch(`${base}/api/notifications/run`, { method: "POST" })).status, 401);
  assert.equal((await fetch(`${base}/api/notifications/run`, { method: "POST", headers: { authorization: "Bearer wrong" } })).status, 401);
  const ran = await fetch(`${base}/api/notifications/run`, { method: "POST", headers: { authorization: `Bearer ${CRON_SECRET}` } });
  assert.equal(ran.status, 200);
  assert.equal((await ran.json()).connected, true);
  const reminder = (await adminDb.query(
    "select n.status from notifications n join appointments a on a.id = n.appointment_id where a.reference = $1 and n.kind = 'reminder'", [ref])).rows[0];
  assert.equal(reminder.status, "queued");

  await panel.getByRole("switch", { name: "Send text messages" }).click();
  await panel.getByText("Text messages are off").waitFor({ timeout: 15000 });
  await p.close();
});

// ---- Payments, reports and Nepali dates -------------------------------------------------------
test("payments: taken in parts by different methods, and an owner can void a wrong one", async () => {
  const day = addDays(target, 9);
  const time = (await slotsFor(["haircut"], day))[0];
  const ref = (await anonDb.query("select book_appointment_multi(array['haircut'], $1::date, $2, 'Paying Customer', '9845454545') as r", [day, time])).rows[0].r.reference;
  const p = await page();
  await signIn(p);
  await p.goto(`${base}/admin/bookings?q=${ref}`);
  const cell = p.locator(`[data-payment="${ref}"]`).first();
  assert.equal(await cell.locator("[data-payment-summary]").innerText(), "Not paid");

  await cell.getByRole("button", { name: /^Payments/ }).click();
  await cell.getByLabel("Amount (NPR)").fill("300");
  await cell.getByRole("button", { name: "Record NPR 300" }).click();
  await cell.getByText("Paid NPR 300 · Cash · NPR 200 left").waitFor({ timeout: 15000 });

  await cell.getByRole("button", { name: /^Payments/ }).click();
  assert.equal(await cell.getByLabel("Amount (NPR)").inputValue(), "200", "the rest is suggested");
  await cell.getByText("Fonepay", { exact: true }).click();
  await cell.getByRole("button", { name: "Record NPR 200" }).click();
  await cell.getByText("Paid NPR 500 · Cash, Fonepay").waitFor({ timeout: 15000 });

  await cell.getByRole("button", { name: /^Payments/ }).click();
  await cell.getByRole("button", { name: "Void NPR 300 Cash" }).click();
  await cell.getByText("Paid NPR 200 · Fonepay · NPR 300 left").waitFor({ timeout: 15000 });
  const rows = (await adminDb.query(
    "select p.amount_npr, p.method, p.voided_at is not null as voided, p.recorded_by is not null as by from payments p join appointments a on a.id = p.appointment_id where a.reference = $1 order by p.created_at", [ref])).rows;
  assert.deepEqual(rows.map((r) => [r.amount_npr, r.method, r.voided, r.by]), [[300, "cash", true, true], [200, "fonepay", false, true]]);
  await p.close();
});

test("reports: money and bookings for a range, and a spreadsheet export that can't run formulas", async () => {
  const day = addDays(target, 10);
  const time = (await slotsFor(["facial"], day))[0];
  await anonDb.query("select book_appointment_multi(array['facial'], $1::date, $2, '=SUM(1+1)', '9856565656')", [day, time]);
  const p = await page();
  await signIn(p);
  await p.goto(`${base}/admin`);
  await p.getByRole("link", { name: "Reports" }).first().click();
  await p.waitForSelector("h1:has-text('Reports')");
  // Received today (the payments test above) shows under This month.
  const received = (await adminDb.query(
    "select coalesce(sum(amount_npr), 0)::int n from payments where voided_at is null and (created_at at time zone 'Asia/Kathmandu')::date >= date_trunc('month', now() at time zone 'Asia/Kathmandu')::date")).rows[0].n;
  assert.ok((await p.locator("[data-report-tiles]").innerText()).includes(received.toLocaleString("en-US")));
  assert.ok((await p.locator("[data-report-received]").innerText()).includes("Fonepay"));
  assert.ok(await noSideways(p));

  // A range that covers the new booking: treatments, specialists and busy times fill in.
  const from = addDays(day, -1), to = addDays(day, 1);
  await p.goto(`${base}/admin/reports?from=${from}&to=${to}`);
  assert.ok((await p.locator("[data-report-services]").innerText()).includes("Facial"));
  assert.ok(await p.locator("[data-report-busy] td[title]").count() > 0);

  const res = await p.request.get(`${base}/admin/reports/export?from=${from}&to=${to}`);
  assert.equal(res.status(), 200);
  assert.match(res.headers()["content-type"], /text\/csv/);
  const csv = await res.text();
  assert.ok(csv.startsWith("\uFEFFdate,time,reference,customer"), csv.slice(0, 60));
  assert.ok(csv.includes(`"'=SUM(1+1)"`), "a name starting with = is made safe for spreadsheets");
  assert.equal((await fetch(`${base}/admin/reports/export?from=${from}&to=${to}`)).status, 401, "not without signing in");
  await p.close();

  // Staff can't see reports or export.
  const s = await browser.newContext(PHONE);
  const sp = await s.newPage();
  await signIn(sp, STAFF);
  await sp.goto(`${base}/admin/reports`);
  assert.ok((await sp.locator("main").innerText()).includes("Only an owner can manage reports"));
  assert.equal((await sp.request.get(`${base}/admin/reports/export?from=${from}&to=${to}`)).status(), 403);
  await s.close();
});

test("Nepali (BS) dates appear beside the usual dates", async () => {
  const { formatBs } = await import("../../lib/nepali-date.ts");
  const p = await page();
  await signIn(p);
  await p.goto(`${base}/admin/calendar?date=2026-12-01`);
  assert.equal(await p.locator("[data-bs-date]").innerText(), "15 Mangsir 2083");
  assert.equal(formatBs("2026-12-01"), "15 Mangsir 2083");
  await p.goto(`${base}/book?service=haircut`);
  await chooseDate(p, target);
  assert.ok((await p.locator("aside").innerText()).includes(formatBs(target)));
  await p.close();
});

test("accounts: five wrong passwords lock the account; the owner resets it from the Team page", async () => {
  const ctx = await browser.newContext(PHONE);
  const p = await ctx.newPage();
  for (let i = 0; i < 5; i++) {
    await p.goto(`${base}/admin`);
    await p.fill("#email", STAFF.email);
    await p.fill("#password", `wrong-${i}`);
    await p.getByRole("button", { name: "Sign in" }).click();
    await p.waitForSelector("#password-error:not(:empty)");
    assert.match(await p.locator("#password-error").innerText(), /don't match an active account/);
  }
  await p.goto(`${base}/admin`);
  await p.fill("#email", STAFF.email);
  await p.fill("#password", STAFF.password);
  await p.getByRole("button", { name: "Sign in" }).click();
  await p.waitForSelector("#password-error:not(:empty)");
  assert.match(await p.locator("#password-error").innerText(), /locked/);
  await ctx.close();

  const o = await page();
  await signIn(o);
  await o.goto(`${base}/admin/team`);
  const row = o.locator("li", { hasText: STAFF.email }).first();
  assert.ok((await row.innerText()).includes("Locked after failed sign-ins"));
  STAFF.password = `reset-${randomBytes(8).toString("hex")}`;
  await row.getByRole("button", { name: "Reset password" }).click();
  await row.locator('input[type="password"]').fill(STAFF.password);
  await row.getByRole("button", { name: "Set password" }).click();
  await row.getByText("Password reset").waitFor({ timeout: 15000 });
  await o.close();
});

test("accounts: staff see only the overview and bookings, without revenue, and owner pages refuse them", async () => {
  const ctx = await browser.newContext(PHONE);
  const p = await ctx.newPage();
  await signIn(p, STAFF);
  const tabs = await p.locator('nav[aria-label="Dashboard"] a').allInnerTexts();
  assert.deepEqual(tabs.map((t) => t.trim()), ["Overview", "Bookings", "Calendar"]);
  const overview = await p.locator("main").innerText();
  assert.ok(!overview.includes("Booked value this month") && overview.includes("Completed this month"));
  for (const route of ["/admin/services", "/admin/staff", "/admin/settings", "/admin/team"]) {
    await p.goto(base + route);
    assert.ok((await p.locator("main").innerText()).includes("Only an owner can manage"), route);
  }
  await p.goto(`${base}/admin/bookings`);
  assert.ok(await p.locator("#appointment-search").count());
  await ctx.close();
});

test("accounts: signing out ends the session on the server, so a copied cookie stops working", async () => {
  const ctx = await browser.newContext(PHONE);
  const p = await ctx.newPage();
  await signIn(p, STAFF);
  const cookie = (await ctx.cookies()).find((c) => c.name === "dl_session");
  assert.ok(cookie?.httpOnly && cookie.sameSite === "Strict");
  await p.getByRole("button", { name: "Sign out" }).first().click();
  await p.waitForSelector("#password");
  const replay = await browser.newContext(PHONE);
  await replay.addCookies([cookie]);
  const r = await replay.newPage();
  await r.goto(`${base}/admin`);
  assert.equal(await r.locator("#password").count(), 1, "a signed-out cookie must not open the dashboard");
  await replay.close();
  await ctx.close();
});

test("accounts: turning someone's access off ends their open session at once", async () => {
  const ctx = await browser.newContext(PHONE);
  const p = await ctx.newPage();
  await signIn(p, STAFF);
  const o = await page();
  await signIn(o);
  await o.goto(`${base}/admin/team`);
  const row = o.locator("li", { hasText: STAFF.email }).first();
  await row.getByRole("button", { name: "Turn off access" }).click();
  await row.getByRole("status").getByText("Access turned off").waitFor({ timeout: 15000 });
  await p.goto(`${base}/admin`);
  assert.equal(await p.locator("#password").count(), 1);
  await row.getByRole("button", { name: "Turn access back on" }).click();
  await row.getByRole("status").getByText("Access turned back on").waitFor({ timeout: 15000 });
  await o.close();
  await ctx.close();
});

test("accounts: changing your own password keeps you signed in and signs out your other devices", async () => {
  const other = await browser.newContext(PHONE);
  const otherPage = await other.newPage();
  await signIn(otherPage, STAFF);
  const ctx = await browser.newContext(PHONE);
  const p = await ctx.newPage();
  await signIn(p, STAFF);
  await p.goto(`${base}/admin/account`);
  const next = `changed-${randomBytes(8).toString("hex")}`;
  await p.fill("#account-current", STAFF.password);
  await p.fill("#account-next", next);
  await p.fill("#account-confirm", next);
  await p.getByRole("button", { name: "Change password" }).click();
  await p.getByText("Password changed").waitFor({ timeout: 15000 });
  STAFF.password = next;
  await p.goto(`${base}/admin`);
  assert.equal(await p.locator("h1:has-text('Overview')").count(), 1, "this device stays signed in");
  await otherPage.goto(`${base}/admin`);
  assert.equal(await otherPage.locator("#password").count(), 1, "the other device is signed out");
  await ctx.close();
  await other.close();
});

test("accounts: the only owner can't remove their own owner access", async () => {
  const o = await page();
  await signIn(o);
  await o.goto(`${base}/admin/team`);
  const me = o.locator("li", { hasText: OWNER.email }).first();
  assert.ok((await me.innerText()).includes("(you)"));
  assert.equal(await me.getByRole("button", { name: "Turn off access" }).count(), 0);
  assert.equal(await me.getByRole("button", { name: "Make staff" }).count(), 0);
  await o.close();
});

test("self-service: the confirmation's private link moves and cancels the booking; the dashboard shows who cancelled", async () => {
  const ctx = await browser.newContext(PHONE);
  const p = await ctx.newPage();
  // Book through the site and follow the link on the confirmation.
  await p.goto(`${base}/book?service=haircut`);
  const date = addDays(target, 1);
  await chooseDate(p, date);
  const times = await slotsFor(["haircut"], date);
  await timeButton(p, times[0]).click();
  await p.fill("#customer_name", "Link Customer");
  await p.fill("#customer_phone", "9833334444");
  await p.check("#consent");
  await p.getByRole("button", { name: "Confirm booking" }).click();
  await p.waitForSelector("text=You're booked.", { timeout: 8000 }).catch(async (e) => {
    console.log("Booking did not confirm. On-page messages:", await p.locator("[role=alert], .text-danger").allInnerTexts(), "times:", times.slice(0, 3), "date:", date);
    throw e;
  });
  const firstRef = (await p.locator("main").innerText()).match(/DL-[0-9A-F]{6}/)[0];
  const link = await p.locator("[data-manage-link]").getAttribute("href");
  assert.match(link, /\/manage\/[0-9a-f]{64}$/);

  await p.goto(link);
  assert.equal(await p.locator("h1").innerText(), "Your booking");
  assert.ok((await p.locator("main").innerText()).includes("Haircut with"));
  await p.getByRole("button", { name: "Change the time" }).click();
  await p.waitForFunction(() => !document.querySelector("[aria-busy=true]"), null, { timeout: 20000 });
  const newTime = times.at(-1);
  await timeButton(p, newTime).click();
  await p.getByRole("button", { name: `Move to ${fmt12(newTime)}` }).click();
  await p.waitForSelector("text=Your booking has moved.");
  const movedText = await p.locator("main").innerText();
  const newRef = movedText.match(/Booking reference (DL-[0-9A-F]{6})/)[1];
  const newLink = await p.locator("[data-manage-link]").getAttribute("href");
  assert.notEqual(newLink, link);
  assert.ok(movedText.includes(firstRef) && newRef !== firstRef);
  const old = (await adminDb.query("select status, cancelled_by from appointments where reference = $1", [firstRef])).rows[0];
  assert.deepEqual([old.status, old.cancelled_by], ["cancelled", "customer"]);

  // The old link now shows the cancelled booking and offers no changes.
  await p.goto(link);
  assert.equal(await p.locator("h1").innerText(), "This booking is cancelled.");
  assert.equal(await p.getByRole("button", { name: "Change the time" }).count(), 0);

  // Cancel the new booking from its own link.
  await p.goto(newLink);
  await p.getByRole("button", { name: "Cancel booking" }).click();
  await p.getByRole("button", { name: "Yes, cancel it" }).click();
  await p.waitForSelector("h1:has-text('This booking is cancelled.')");
  assert.equal((await adminDb.query("select cancelled_by from appointments where reference = $1", [newRef])).rows[0].cancelled_by, "customer");
  await ctx.close();

  // A made-up link finds nothing.
  const q = await page();
  await q.goto(`${base}/manage/${"0".repeat(64)}`);
  assert.match(await q.locator("h1").innerText(), /couldn.t find that booking/);
  await q.close();

  // The dashboard shows the customer's cancellation.
  const o = await page();
  await signIn(o);
  await o.goto(`${base}/admin/bookings`);
  await o.fill("#appointment-search", firstRef);
  assert.ok((await o.locator("li", { hasText: firstRef }).first().innerText()).includes("by the customer"));
  await o.close();
});

test("the health check reports a working database and reveals nothing else", async () => {
  const res = await fetch(`${base}/api/health`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: "ok" });
  assert.equal(res.headers.get("cache-control"), "no-store");
});

test("security headers are sent and nothing on the main pages breaks the content policy", async () => {
  const res = await fetch(`${base}/`);
  assert.match(res.headers.get("content-security-policy") ?? "", /default-src 'self'/);
  assert.match(res.headers.get("content-security-policy") ?? "", /frame-ancestors 'none'/);
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.equal(res.headers.get("x-frame-options"), "DENY");
  assert.ok(res.headers.get("strict-transport-security"));
  assert.equal(res.headers.get("x-powered-by"), null);
  const ctx = await browser.newContext(DESKTOP);
  const p = await ctx.newPage();
  const violations = [];
  p.on("console", (m) => /Content Security Policy|Refused to/i.test(m.text()) && violations.push(m.text().slice(0, 200)));
  for (const path of ["/", "/services", "/gallery", "/contact", "/privacy", "/terms", "/book?service=facial", "/admin"]) {
    await p.goto(base + path, { waitUntil: "networkidle" });
  }
  await ctx.close();
  assert.deepEqual(violations, []);
});

test("desktop: public pages have no sideways scroll", async () => {
  const ctx = await browser.newContext(DESKTOP);
  const p = await ctx.newPage();
  for (const path of ["/", "/services", "/about", "/gallery", "/contact", "/privacy", "/terms", "/book?service=facial"]) {
    await p.goto(base + path);
    assert.ok(await noSideways(p), path);
  }
  await ctx.close();
});

test("weekday helper sanity (used by the SQL suites)", () => {
  assert.equal(new Date(`${nthWeekday(DAY.TUE)}T00:00:00Z`).getUTCDay(), DAY.TUE);
});
