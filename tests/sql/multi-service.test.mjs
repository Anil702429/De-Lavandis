// Multi-service bookings: sequencing, assignment, availability, atomicity, concurrency,
// cancellation, history and permissions, against real PostgreSQL.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { DAY, nthWeekday, startTestDb } from "../support/test-db.mjs";

let db, owner, anon, admin, sup;
const errOf = async (c, sql, params) => { try { await c.query(sql, params); return null; } catch (e) { return { code: e.code, message: e.message }; } };
const codeOf = async (c, sql, params) => (await errOf(c, sql, params))?.code ?? "ok";
// Each test booking gets its own phone number, so the per-number limit doesn't interfere.
let phoneSeq = 0;
const nextPhone = () => `97${String(10_000_000 + ++phoneSeq)}`;
const bookM = (c, ids, date, time, name = "Multi Customer") =>
  c.query("select book_appointment_multi($1::text[], $2::date, $3::text, $4::text, $5::text) as r", [ids, date, time, name, nextPhone()]).then((x) => x.rows[0].r);
const tryBookM = (c, ids, date, time, name) => bookM(c, ids, date, time, name).then((r) => r, (e) => ({ error: e.message, code: e.code }));
const slotsM = (c, ids, date) => c.query("select slot_time from available_slots_multi($1::text[], $2::date)", [ids, date]).then((x) => x.rows.map((r) => r.slot_time));
const itemsOf = (ref) => owner.query(`
  select i.position, i.service_id, st.name as staff, i.status, i.price_npr, i.duration_min,
         to_char(i.starts_at at time zone 'Asia/Kathmandu', 'HH24:MI') as s, to_char(i.ends_at at time zone 'Asia/Kathmandu', 'HH24:MI') as e
    from appointments a join appointment_items i on i.appointment_id = a.id join staff st on st.id = i.staff_id
   where a.reference = $1 order by i.position`, [ref]).then((r) => r.rows);
const parentOf = (ref) => owner.query(`
  select id, status, price_npr, duration_min, service_id, staff_id,
         to_char(starts_at at time zone 'Asia/Kathmandu', 'HH24:MI') as s, to_char(ends_at at time zone 'Asia/Kathmandu', 'HH24:MI') as e
    from appointments where reference = $1`, [ref]).then((r) => r.rows[0]);
const counts = () => owner.query("select (select count(*)::int from appointments) as bookings, (select count(*)::int from appointment_items) as items").then((r) => r.rows[0]);
const contiguous = (items) => items.every((it, k) => k === 0 || items[k - 1].e === it.s);
const QUALIFIED = { haircut: ["Asmita", "Rohan"], "face-waxing": ["Asmita", "Pooja"], facial: ["Pooja", "Sunita"], "eye-lash-extensions": ["Pooja"], "spa-body-massage": ["Sunita"] };
const DURATION = { haircut: 30, "face-waxing": 30, facial: 60, "eye-lash-extensions": 45, "spa-body-massage": 60 };

const mon = nthWeekday(DAY.MON, 0);
const tue = nthWeekday(DAY.TUE, 0);
const thu = nthWeekday(DAY.THU, 0);
const fri = nthWeekday(DAY.FRI, 0);
let multi;

before(async () => {
  db = await startTestDb();
  [owner, anon, admin, sup] = await Promise.all(["owner", "anon", "admin", "super"].map((r) => db.connect(r)));
  multi = await bookM(anon, ["haircut", "face-waxing", "facial"], mon, "14:00");
});
after(async () => {
  await Promise.all([owner, anon, admin, sup].map((c) => c?.end()));
  await db?.stop();
});

test("single service still works and leaves the legacy columns empty", async () => {
  const r = await anon.query("select book_appointment('haircut', $1::date, '12:00', 'Single Customer', $2) as r", [mon, nextPhone()]).then((x) => x.rows[0].r);
  const items = await itemsOf(r.reference);
  const p = await parentOf(r.reference);
  assert.equal(items.length, 1);
  assert.equal(`${items[0].s}-${items[0].e}`, "12:00-12:30");
  assert.equal(p.service_id, null);
  assert.equal(p.staff_id, null);
  assert.equal(r.items.length, 1);
  assert.deepEqual(
    await anon.query("select slot_time from available_slots('facial', $1::date)", [mon]).then((x) => x.rows.map((r) => r.slot_time)),
    await slotsM(anon, ["facial"], mon),
  );
});

test("three services: one booking, back to back in the chosen order, with totals", async () => {
  const items = await itemsOf(multi.reference);
  const p = await parentOf(multi.reference);
  assert.deepEqual(items.map((i) => i.service_id), ["haircut", "face-waxing", "facial"]);
  assert.deepEqual(items.map((i) => `${i.s}-${i.e}`), ["14:00-14:30", "14:30-15:00", "15:00-16:00"]);
  assert.ok(contiguous(items));
  assert.deepEqual({ s: p.s, e: p.e, min: p.duration_min, price: p.price_npr }, { s: "14:00", e: "16:00", min: 120, price: 2800 });
  assert.equal(multi.service_name, "Haircut + Face Waxing + Facial");
  assert.equal(multi.end_time, "16:00");
  multi.items.forEach((it, k) => assert.deepEqual([it.staff_name, it.start, it.end], [items[k].staff, items[k].s, items[k].e]));
});

test("each service goes to a qualified specialist; different specialists are used", async () => {
  const items = await itemsOf(multi.reference);
  for (const i of items) assert.ok(QUALIFIED[i.service_id].includes(i.staff), `${i.service_id}:${i.staff}`);
  assert.ok(new Set(items.map((i) => i.staff)).size >= 2);
});

test("one specialist can do consecutive services (Tuesday 11:00: only Asmita can)", async () => {
  const r = await bookM(anon, ["haircut", "face-waxing"], tue, "11:00");
  const items = await itemsOf(r.reference);
  assert.deepEqual(items.map((i) => `${i.staff} ${i.s}-${i.e}`), ["Asmita 11:00-11:30", "Asmita 11:30-12:00"]);
});

test("the database refuses a service given to someone not trained for it", async () => {
  const e = await errOf(owner, `with b as (insert into appointments (reference, customer_name, customer_phone, starts_at, ends_at, price_npr, duration_min)
      values ('UQ-TEST', 'Unqualified Test', '9800004444', ($1::date + time '15:00') at time zone 'Asia/Kathmandu', ($1::date + time '16:00') at time zone 'Asia/Kathmandu', 1500, 60) returning id)
    insert into appointment_items (appointment_id, position, service_id, staff_id, starts_at, ends_at, price_npr, duration_min)
    select b.id, 1, 'facial', '00000000-0000-4000-8000-000000000002', ($1::date + time '15:00') at time zone 'Asia/Kathmandu', ($1::date + time '16:00') at time zone 'Asia/Kathmandu', 1500, 60 from b`, [tue]);
  assert.equal(e?.message, "staff_not_qualified");
});

test("a conflict on only the second or third service refuses the whole booking and leaves nothing", async () => {
  await bookM(anon, ["eye-lash-extensions"], thu, "12:30", "Lash Holder"); // Pooja, the only lash specialist: 12:30-13:15
  assert.ok((await slotsM(anon, ["haircut"], thu)).includes("12:00"));
  assert.ok(!(await slotsM(anon, ["haircut", "eye-lash-extensions"], thu)).includes("12:00"));
  for (const [ids, time] of [[["haircut", "eye-lash-extensions"], "12:00"], [["haircut", "face-waxing", "eye-lash-extensions"], "11:30"]]) {
    const before = await counts();
    const r = await tryBookM(anon, ids, thu, time, "Should Fail");
    assert.equal(r.error, "slot_unavailable");
    assert.deepEqual(await counts(), before);
  }
  assert.equal((await owner.query("select count(*)::int n from appointments a where not exists (select 1 from appointment_items i where i.appointment_id = a.id)")).rows[0].n, 0);
});

async function bookableTimes(ids, date) {
  const total = ids.reduce((s, id) => s + DURATION[id], 0);
  const out = [];
  for (let m = 11 * 60; m + total <= 20 * 60; m += 30) {
    const t = `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    await anon.query("begin");
    const r = await tryBookM(anon, ids, date, t, "Probe Customer");
    await anon.query("rollback");
    if (!r.error) out.push(t);
  }
  return out;
}
for (const seq of [["haircut", "eye-lash-extensions"], ["haircut", "face-waxing", "eye-lash-extensions"], ["facial", "spa-body-massage"], ["eye-lash-extensions", "haircut", "facial"]]) {
  test(`offered times are exactly the times that really book: ${seq.join(" > ")}`, async () => {
    assert.deepEqual(await slotsM(anon, seq, thu), await bookableTimes(seq, thu));
  });
}

test("sequences that would run past closing are refused; the last start leaves room", async () => {
  assert.equal((await tryBookM(anon, ["haircut", "facial", "spa-body-massage"], thu, "18:00")).error, "slot_unavailable");
  assert.equal((await slotsM(anon, ["haircut", "facial"], nthWeekday(DAY.FRI, 2))).at(-1), "18:30");
});

for (const [label, ids, msg] of [
  ["a repeated service", ["haircut", "haircut"], "invalid_details"],
  ["an empty list", [], "invalid_details"],
  ["more than 5 services", ["haircut", "facial", "face-waxing", "eye-lash-extensions", "spa-body-massage", "x"], "invalid_details"],
  ["an unknown service", ["haircut", "no-such-service"], "service_unavailable"],
]) {
  test(`refused with no times offered: ${label}`, async () => {
    assert.equal((await tryBookM(anon, ids, thu, "15:00")).error, msg);
    assert.deepEqual(await slotsM(anon, ids, thu), []);
  });
}

let burstWinners = [];
test("ten simultaneous multi-service attempts on separate sessions: exactly two fit", async () => {
  const conns = await Promise.all(Array.from({ length: 10 }, () => db.connect("anon")));
  try {
    const results = await Promise.all(conns.map((c, i) => tryBookM(c, ["haircut", "facial"], fri, "14:00", `Burst Customer ${i}`)));
    burstWinners = results.filter((r) => r.reference);
    assert.equal(burstWinners.length, 2, JSON.stringify(results.map((r) => r.reference ?? r.error)));
    const items = await Promise.all(burstWinners.map((w) => itemsOf(w.reference)));
    assert.equal(new Set(items.map((its) => its[0].staff)).size, 2);
    assert.equal(new Set(items.map((its) => its[1].staff)).size, 2);
    // Many bookings on two dates at once: one lock per booking, so no deadlocks.
    const mixed = await Promise.all(conns.map((c, i) => tryBookM(c, i % 2 ? ["facial", "haircut"] : ["haircut", "facial"],
      i % 3 ? nthWeekday(DAY.FRI, 1) : nthWeekday(DAY.MON, 1), ["12:00", "13:00", "15:00", "16:00", "17:00"][i % 5], `Mixed ${i}`)));
    assert.ok(mixed.every((r) => r.reference || r.error === "slot_unavailable"), JSON.stringify(mixed.map((r) => r.reference ?? r.code)));
  } finally {
    await Promise.all(conns.map((c) => c.end()));
  }
});

test("cancelling releases every specialist interval; restoring into taken time fails as a whole", async () => {
  assert.ok(!(await slotsM(anon, ["haircut", "facial"], fri)).includes("14:00"));
  const victim = await parentOf(burstWinners[0].reference);
  await admin.query("update appointments set status = 'cancelled' where id = $1", [victim.id]);
  assert.ok((await itemsOf(burstWinners[0].reference)).every((i) => i.status === "cancelled"));
  assert.ok((await slotsM(anon, ["haircut", "facial"], fri)).includes("14:00"));
  await bookM(anon, ["haircut", "facial"], fri, "14:00", "Rebook Customer");
  assert.equal((await errOf(admin, "update appointments set status = 'confirmed' where id = $1", [victim.id]))?.code, "23P01");
  assert.equal((await parentOf(burstWinners[0].reference)).status, "cancelled");
  assert.ok((await itemsOf(burstWinners[0].reference)).every((i) => i.status === "cancelled"));
});

test("status changes apply to the whole booking; the dashboard cannot touch single services", async () => {
  const p = await parentOf(multi.reference);
  await admin.query("update appointments set status = 'completed' where id = $1", [p.id]);
  assert.ok((await itemsOf(multi.reference)).every((i) => i.status === "completed"));
  await admin.query("update appointments set status = 'confirmed' where id = $1", [p.id]);
  assert.ok((await itemsOf(multi.reference)).every((i) => i.status === "confirmed"));
  const item = (await owner.query("select id from appointment_items limit 1")).rows[0].id;
  assert.equal(await codeOf(admin, "update appointment_items set status = 'cancelled' where id = $1", [item]), "42501");
  assert.equal(await codeOf(admin, "delete from appointment_items where id = $1", [item]), "42501");
  assert.equal(await codeOf(admin, "update appointments set price_npr = 1 where id = $1", [p.id]), "42501");
});

test("price and length changes don't rewrite existing bookings", async () => {
  await admin.query("update services set price_npr = 1650, duration_min = 75 where id = 'facial'");
  try {
    const items = await itemsOf(multi.reference);
    const p = await parentOf(multi.reference);
    assert.deepEqual([items[2].price_npr, items[2].duration_min, items[2].e, p.price_npr, p.duration_min], [1500, 60, "16:00", 2800, 120]);
    const newer = await bookM(anon, ["facial"], nthWeekday(DAY.MON, 2), "13:00", "New Price Customer");
    assert.deepEqual([newer.price_npr, newer.duration_min, newer.items[0].end], [1650, 75, "14:15"]);
  } finally {
    await admin.query("update services set price_npr = 1500, duration_min = 60 where id = 'facial'");
  }
});

// ---- Spam protection: upcoming bookings per phone number ---------------------------------
const bookAs = (c, phone, date, time, service = "haircut") =>
  c.query("select book_appointment_multi($1::text[], $2::date, $3::text, 'Phone Cap Test', $4::text) as r", [[service], date, time, phone])
    .then((x) => x.rows[0].r, (e) => ({ error: e.message }));

test("one phone number may hold only the configured number of upcoming bookings (default 3)", async () => {
  // Wednesdays: unused by the other tests, and inside the 30-day booking window.
  const d1 = nthWeekday(DAY.WED, 0), d2 = nthWeekday(DAY.WED, 1);
  // The same number written three ways counts as one number.
  assert.ok((await bookAs(anon, "9801234567", d1, "11:00")).reference);
  assert.ok((await bookAs(anon, "980-123 4567", d1, "12:00")).reference);
  assert.ok((await bookAs(anon, "+977 9801234567", d2, "11:00")).reference);
  assert.equal((await bookAs(anon, "9801234567", d2, "12:00")).error, "too_many_bookings");
  // A different number is unaffected.
  assert.ok((await bookAs(anon, "9807654321", d2, "12:00")).reference);
});

test("cancelled bookings don't count, and the limit follows Settings", async () => {
  const d2 = nthWeekday(DAY.WED, 1);
  await admin.query("update appointments set status = 'cancelled' where customer_phone = '980-123 4567'");
  assert.ok((await bookAs(anon, "9801234567", d2, "13:00")).reference);
  assert.equal((await bookAs(anon, "9801234567", d2, "14:00")).error, "too_many_bookings");
  await admin.query("update settings set max_upcoming_per_phone = 4 where id = 1");
  try {
    assert.ok((await bookAs(anon, "9801234567", d2, "14:00")).reference);
    assert.equal((await bookAs(anon, "9801234567", d2, "15:00")).error, "too_many_bookings");
  } finally {
    await admin.query("update settings set max_upcoming_per_phone = 3 where id = 1");
  }
  assert.equal(await codeOf(admin, "update settings set max_upcoming_per_phone = 0 where id = 1"), "23514");
});

test("simultaneous requests from one number on different dates can't slip past the limit", async () => {
  // Five different dates (one lock each), all inside the booking window, none used elsewhere.
  const dates = [nthWeekday(DAY.SUN, 0), nthWeekday(DAY.SUN, 1), nthWeekday(DAY.SAT, 0), nthWeekday(DAY.SAT, 1), nthWeekday(DAY.WED, 2)];
  const conns = await Promise.all(dates.map(() => db.connect("anon")));
  try {
    const results = await Promise.all(conns.map((c, i) => bookAs(c, "9811110000", dates[i], "16:00")));
    assert.equal(results.filter((r) => r.reference).length, 3, JSON.stringify(results));
    assert.equal(results.filter((r) => r.error === "too_many_bookings").length, 2);
  } finally {
    await Promise.all(conns.map((c) => c.end()));
  }
});

test("data integrity: no unqualified assignments, no overlaps, statuses in step", async () => {
  const q = async (sql) => (await owner.query(sql)).rows[0].n;
  assert.equal(await q("select count(*)::int n from appointment_items i where not exists (select 1 from staff_services ss where ss.staff_id = i.staff_id and ss.service_id = i.service_id)"), 0);
  assert.equal(await q("select count(*)::int n from appointment_items i join appointments a on a.id = i.appointment_id where i.status <> a.status"), 0);
  assert.equal(await q(`select count(*)::int n from appointment_items a join appointment_items b on a.staff_id = b.staff_id and a.id < b.id
    and a.status in ('confirmed','completed') and b.status in ('confirmed','completed') and tstzrange(a.starts_at, a.ends_at, '[)') && tstzrange(b.starts_at, b.ends_at, '[)')`), 0);
});
