// Payments recorded in the dashboard: who can record and void them, and that they can't be
// edited or deleted.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { DAY, nthWeekday, startTestDb } from "../support/test-db.mjs";

let db, owner, anon, admin, booking, staffId;
const errOf = async (c, sql, params) => { try { await c.query(sql, params); return null; } catch (e) { return { code: e.code, message: e.message }; } };
const pay = (amount, method = "cash", by = staffId) =>
  admin.query("insert into payments (appointment_id, amount_npr, method, recorded_by) values ($1, $2, $3, $4) returning id", [booking, amount, method, by]).then((r) => r.rows[0].id);

before(async () => {
  db = await startTestDb();
  [owner, anon, admin] = await Promise.all(["owner", "anon", "admin"].map((r) => db.connect(r)));
  const r = (await anon.query("select book_appointment_multi(array['haircut','facial'], $1::date, '12:00', 'Paying Guest', '9800055555') as r", [nthWeekday(DAY.MON, 0)])).rows[0].r;
  booking = (await owner.query("select id from appointments where reference = $1", [r.reference])).rows[0].id;
  staffId = (await admin.query("insert into admin_users (email, name, role, password_hash) values ('till@example.com', 'Till Staff', 'staff', 'x') returning id")).rows[0].id;
});
after(async () => {
  await Promise.all([owner, anon, admin].map((c) => c?.end()));
  await db?.stop();
});

test("a booking can be paid in parts, by different methods", async () => {
  await pay(1000, "cash");
  await pay(1000, "fonepay");
  const { n, total } = (await admin.query("select count(*)::int n, sum(amount_npr)::int total from payments where appointment_id = $1 and voided_at is null", [booking])).rows[0];
  assert.deepEqual([n, total], [2, 2000]);
});

test("amounts must be positive and methods known", async () => {
  for (const [amount, method] of [[0, "cash"], [-5, "cash"], [100, "bitcoin"]]) {
    assert.equal((await errOf(admin, "insert into payments (appointment_id, amount_npr, method) values ($1, $2, $3)", [booking, amount, method]))?.code, "23514", `${amount} ${method}`);
  }
});

test("a payment can't be edited or deleted, only voided once", async () => {
  const id = await pay(500, "esewa");
  // The dashboard role has no right to change the amount or delete...
  assert.equal((await errOf(admin, "update payments set amount_npr = 1 where id = $1", [id]))?.code, "42501");
  assert.equal((await errOf(admin, "delete from payments where id = $1", [id]))?.code, "42501");
  // ...and even the owner role can't change what was recorded.
  assert.equal((await errOf(owner, "update payments set amount_npr = 1 where id = $1", [id]))?.message, "payment_fixed");
  await admin.query("update payments set voided_at = now(), voided_by = $2 where id = $1", [id, staffId]);
  assert.equal((await errOf(admin, "update payments set voided_at = null, voided_by = null where id = $1", [id]))?.message, "payment_voided");
  // Only a voided payment can name who voided it.
  const other = await pay(100, "card");
  assert.equal((await errOf(admin, "update payments set voided_by = $2 where id = $1", [other, staffId]))?.code, "23514");
});

test("removing a dashboard account keeps its payments, just without the name", async () => {
  const before = (await owner.query("select count(*)::int n from payments where recorded_by = $1", [staffId])).rows[0].n;
  assert.ok(before > 0);
  await owner.query("delete from admin_users where id = $1", [staffId]);
  const after = (await owner.query("select count(*)::int n, count(recorded_by)::int named from payments where appointment_id = $1", [booking])).rows[0];
  assert.ok(after.n >= before);
  assert.equal(after.named, 0);
});

test("the public role can't see or record payments", async () => {
  assert.equal((await errOf(anon, "select * from payments"))?.code, "42501");
  assert.equal((await errOf(anon, "insert into payments (appointment_id, amount_npr, method) values ($1, 1, 'cash')", [booking]))?.code, "42501");
});
