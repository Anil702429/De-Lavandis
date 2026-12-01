# De Lavandis

Website and instant online booking for De Lavandis Unisex Beauty Salon & Spa, Naharchowk, Gaidakot. Installable as an app (PWA).

Built with Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, shadcn/ui with Base UI, PostgreSQL (local, through node-postgres), React Hook Form, Zod 4 and Serwist.

## What's in it

| Route | What it does |
| --- | --- |
| `/` | Home: hero, introduction, services by category, how a visit works, gallery preview, reviews, location, booking call |
| `/services` | Every bookable service by category, with price, length and a Book button |
| `/about` | Salon story and approach. **The story text is draft copy**, labelled as such on the page |
| `/gallery` | Photo grid with a full-screen viewer. **Demonstration photos from Unsplash**, labelled as such |
| `/contact` | Phone, WhatsApp, address with directions, opening hours, map |
| `/book` | Instant booking: one or more treatments, date, live free times for the whole visit, details, confirmation with reference, each treatment's specialist and a calendar file |
| `/admin` | Owner dashboard: overview, bookings, services, staff and hours, settings. Not linked from the public site |

## How booking works

Customers choose one or more treatments (up to 5), a date and a start time. The treatments are done one after another, in the order chosen, and each can be done by a different specialist. Customers never choose staff: for each service, the database knows who performs it (`staff_services`) and when each person works (`staff_hours`).

A booking is stored as one row in `appointments` (reference, customer, status, overall start and end, total price and total length) plus one row per treatment in `appointment_items` (service, specialist, its own start and end, and the price and length it was booked at, so later price changes don't rewrite history).

- `available_slots_multi(services[], date)` returns the start times at which **every** treatment, at its exact place in the sequence, has a qualified person who is working for that whole interval, isn't on a day off, and has nothing else booked (counting buffer time). Closed days return no times. The treatments' intervals never overlap each other, so the person chosen for one can't block another; a returned time is guaranteed to be bookable as a whole.
- `book_appointment_multi(services[], date, time, name, phone)` re-checks everything, takes a PostgreSQL advisory lock for that date, then assigns the least-busy free, qualified specialist to each treatment in turn and inserts the booking and its treatments, all in one transaction. If any treatment can't be assigned, the whole booking is rolled back: nothing is left behind. A booking never crosses midnight, so one lock per booking covers every treatment and bookings can't deadlock. Two people confirming the last free specialist at the same moment can't both succeed: one is booked, the other is told the time was just taken.
- `available_slots(service, date)` and `book_appointment(service, ...)` still work, as one-treatment versions.
- As a last line of defence, an exclusion constraint on `appointment_items` makes overlapping work for the same specialist impossible, and a trigger refuses any treatment given to someone not trained for it, whatever writes the rows.
- A booking's status applies to all its treatments: cancelling it in `/admin` frees every specialist's interval immediately, and restoring it fails as a whole if any interval has since been taken. The dashboard can change a booking's status only; it can't cancel, move or re-price one treatment on its own.

The public website connects as `delavandis_anon`, which can only read active services and the settings row, and call the availability and booking functions. It has no privileges at all on staff or booking tables. The functions run as the table owner (`SECURITY DEFINER`), so they can check staff and bookings without the public role being able to read them.

### Walk-ins, phone bookings and moving bookings

- **New booking** (`/admin/bookings/new`, owners and staff): for walk-ins and phone calls. Choose the treatments in order, a date and a free time, then the customer's name and number. Specialists are assigned exactly as online. The confirmation shows the customer's private link with a Copy button, to send them yourself (for example on WhatsApp).
- Salon bookings skip only the online-only rules: they work while online booking is paused, up to a year ahead, beyond the per-number limit, for services hidden from the site, and for earlier times today (a walk-in who has already sat down). They never skip closed days, opening hours, specialists' hours or days off, buffers, or the overlap rule.
- **Move** (on any confirmed booking in `/admin/bookings`): choose a new date and time. The booking keeps its reference, its customer link (which then shows the new time) and the prices it was booked at; its treatments are given to specialists afresh at the new time. The times offered count the booking's own slot as free. One transaction: if the new time can't be done, nothing changes.
- Each booking records how it was made (`appointments.source`: online, walk-in or by phone), shown beside the reference in the dashboard. Earlier bookings count as online.
- In the database these are `admin_book_appointment`, `admin_slots` and `admin_move_appointment`, callable by the dashboard role only. Online bookings and salon bookings share one internal booking routine (`_book`), so the rules can't drift apart.

### Payments, reports and Nepali dates

- **Payments** (`/admin/bookings`, Take payment on a booking): record what the customer paid and how: cash, Fonepay, eSewa, Khalti, card or bank transfer. A booking can be paid in parts; the remaining amount is suggested each time. Anyone signed in can record a payment; only an owner can void a wrong one. Payments are never edited or deleted, which the database enforces with a trigger as well as permissions, so the record shows what really happened. Removing a dashboard account keeps its payments.
- Customers still pay at the salon. Taking payment online needs a merchant account with eSewa, Khalti or Fonepay, which the salon would open itself; it isn't built in.
- **Reports** (`/admin/reports`, owners): for this month, last month, the last or next 30 days, or any range of up to a year:
  - money received by method, by the day it was paid;
  - the value of completed and upcoming work, and completed bookings not yet fully paid;
  - bookings by status, cancellations by who, and the no-show rate;
  - how bookings were made (online, walk-in, phone);
  - each treatment's count and value, and each specialist's booked time, value and no-shows;
  - a busiest-times grid (day of week by hour).
- **Download bookings (CSV)**: every booking in the range, one row each, with treatments, specialists, status, source, price, amount paid and how. Cells that a spreadsheet could read as a formula are made safe.
- **Nepali dates**: Bikram Sambat dates appear beside the usual ones in the booking summary, confirmation and change page, the dashboard's day headings, the calendar, Overview and Reports. They come from the `nepali-date-converter` package, pinned to 3.4.0 and checked in the tests against the BS New Years 2080–2084.

### Text messages

Customers get a text when they book (with their private change-or-cancel link), a reminder before the appointment (24 hours by default), and a note if the salon moves or cancels the booking. A customer who cancels through their link gets a confirmation of that; one who moves their booking gets the new booking's confirmation.

**Messages are off until an owner turns them on** in `/admin/settings` → Text messages to customers, and they can only be turned on once a provider is connected. Nothing is queued while they're off, or for demo bookings. The same section shows the last 30 messages and how each went, and has a "Send due messages now" button.

How it works:

- **The database queues every message** (`notifications`), whichever route changed the booking: the site, the dashboard or a customer's link. Moving a booking drops its old reminder and queues a new one; cancelling drops everything still waiting. Bookings made closer to the appointment than the reminder time get no reminder.
- **The app sends what's due** (`lib/notify/outbox.ts`): straight after each booking change, in the background so nobody waits, and whenever `POST /api/notifications/run` is called. Reminders need that call on a schedule, every 5 minutes is plenty, with the header `Authorization: Bearer <NOTIFY_CRON_SECRET>`. Without the secret set (24+ characters), that address doesn't exist.
- Failed sends are retried after 2, 4, 8 and 16 minutes, then marked failed. Confirmations and change notices that couldn't go out within 6 hours, and reminders for bookings that are no longer coming up, are dropped rather than sent late. Several servers or overlapping runs never send a message twice.
- **The private link** is the one thing a booking doesn't store (only its hash). For the confirmation text it's kept in the queue until the message is sent or given up on, then erased. The links in messages use `SITE_URL`; without it, confirmations give the salon's phone number instead.
- The dashboard's database role can read the queue and record outcomes, but can't add messages or change who they go to; the public role can't see it at all.

**Connecting a provider.** `lib/notify/providers.ts` is the one file to change: add a sender for your SMS gateway or WhatsApp, which calls its API with the number and text, and select it with `NOTIFY_PROVIDER`. Put the provider's key in `.env.local` and read it only on the server. In development (`npm run dev`), `NOTIFY_PROVIDER` defaults to `log`, which writes each message to the terminal with the number masked instead of sending it. In production `log` is refused, so messages can't silently go nowhere. (The browser tests allow it with `NOTIFY_ALLOW_LOG=1`; never set that on a live site.)

The message wording is in `lib/notify/messages.ts`.

### Calendar, counts and pages

- **Calendar** (`/admin/calendar`, owners and staff): one day at a time, one column per specialist. Each treatment is a block (service, customer, time; a walk-in or phone booking says so), with its buffer time hatched after it. Hours outside someone's working hours, their days off ("Away") and closed days are shaded. Previous, Today and Next move between days, or pick a date. Selecting a treatment opens that booking in Bookings. Cancelled bookings aren't shown.
- **Bookings** shows how many bookings each status has in the chosen range (and search), on the filter buttons. The list shows 50 at a time, with Earlier/Later (Newer/Older for past bookings) and "51–100 of 230".
- **Search** looks through every page on the server: name or reference (any part), or phone number digits. Rows on the current page filter as you type; the full results follow a moment later. The search stays in the address, so it survives switching range or status.

### Closed days, days off and buffer time

- **Closed days** (`/admin/settings`, owners): whole days the salon is shut, with an optional reason such as "Tihar". The booking calendar shows them crossed out as "Closed", lists them under the dates, and they can't be chosen. The database refuses new bookings and moves onto them (`salon_closed`) whatever the browser sends. The public role can read only each closure's dates and reason.
- **Days off** (`/admin/staff`, Edit on a person, owners): whole days someone is away. They're not given new work on those days; if nobody else performs a service, it simply isn't offered. Days off are visible only in the dashboard.
- **Existing bookings are never cancelled automatically.** When a closure or day off covers bookings that are still on, the dashboard lists each one with the customer's name, a tap-to-call number and the reference, so the salon can arrange another time.
- **Buffer time** (`/admin/services`, Edit, 0 to 60 minutes in steps of 5): time the specialist stays busy after a service, for cleaning up. Customers don't see it; it only affects which times are offered. Each booked treatment stores when its specialist is free again (`appointment_items.blocked_until`), and the exclusion constraint uses that, so a buffer can't be squeezed into by any route. When the same specialist carries straight on to the next treatment in one booking, the buffer between them is skipped, so every time offered can still be booked.
- Upgrading: existing bookings are busy until their end exactly as before (no buffer), and every service starts with no buffer. Nothing existing changes until you set one.

### Customers changing their own booking

Every new booking gets a private link, shown on the confirmation (with a Copy button) and included in the calendar file. With it, the customer can see their booking, **cancel** it, or **move** it to another time, up to a cutoff before the appointment (default 2 hours, under **Settings**). After the cutoff, the page asks them to call.

- The link holds a random 64-character secret. Only its SHA-256 hash is stored, so the database can't be used to rebuild a link. The page is kept out of search engines and sends no referrer.
- **Moving is one transaction:** the old booking is cancelled and the new one made, with a new reference and link. If the new time can't be booked, nothing changes. The times offered for a move count the customer's own current slot as free.
- The dashboard shows "by the customer" under bookings the customer cancelled; cancellations made in the dashboard are recorded as the salon's.
- Bookings made before this feature have no link; the salon changes those.
- The private booking page is never stored by the offline cache, like the dashboard.

### Privacy policy, terms and consent

`/privacy` and `/terms` are linked from every page's footer and from the booking form. Both are built from `lib/legal.ts` and fill in the live settings (salon name, phone, cutoff, booking window, per-number limit), so they stay accurate when Settings change.

- Customers must tick "I agree to the booking terms and have read the privacy policy" to book online. The server refuses a booking without it, whatever the browser sends.
- Each online booking stores the version agreed to (`appointments.consent_version`, a date). Moving a booking keeps it; bookings from before this feature have none.
- When you change the wording in a way customers should agree to again, set `POLICY_VERSION` in `lib/legal.ts` to that day's date.
- The text describes what this site actually does, but it's a draft, not legal advice. Have it checked against Nepal's Individual Privacy Act, 2075 (2018) before launch.

### Upgrading a database from the single-service version

Re-run `database/schema.sql` in pgAdmin, connected as `delavandis_owner` (stop `npm run dev` first if you like; bookings made during the upgrade simply wait for it). It runs as one transaction and:

1. adds the `appointment_items` table,
2. copies every existing booking into one treatment row, with the same service, specialist, times, price, length and status,
3. moves the overlap rule from `appointments` to `appointment_items`,
4. replaces the booking functions and updates the permissions.

It deletes nothing. The old `service_id` and `staff_id` columns on `appointments` stay, as history for bookings made before the upgrade; new bookings leave them empty. If pgAdmin reports an error, nothing was changed: run `rollback;` and send the message.

## Setup

You need Node.js 20 or newer and PostgreSQL 15 or newer running locally (developed against PostgreSQL 18 on Windows, managed with pgAdmin).

The SQL files for local PostgreSQL are in `database/`. The `supabase/` folder holds the earlier Supabase versions, kept for reference only.

### 1. Create the database and roles

1. In pgAdmin, create a database named **de_lavandis** (Databases > Create > Database), owned by your administrator role (usually `postgres`). Skip this if it already exists.
2. Connected **as the administrator**, open the Query Tool on `de_lavandis` and run **`database/local-setup.sql`**. It creates three roles, only if they don't already exist, and sets who may connect:

   | Role | Used by | May do |
   | --- | --- | --- |
   | `delavandis_owner` | You, to run the next two files | Owns the tables and functions. The app never connects as it. |
   | `delavandis_anon` | The public website | Read active services and settings; call `available_slots()` and `book_appointment()` |
   | `delavandis_admin` | The owner dashboard, on the server | Read and update services, settings, staff, hours and appointment status |

   None of them is a superuser, can bypass row-level security, or can create roles or databases. If a role of the same name already exists, the script leaves it unchanged, and stops if it has any of those rights.
3. Give each role a password: in pgAdmin, open **Login/Group Roles**, then each `delavandis_` role > **Properties** > **Definition** > Password. Setting it there keeps it out of the Query Tool history.
4. In pgAdmin, register a connection that signs in as **`delavandis_owner`** (same host and port, database `de_lavandis`). With that connection, open the Query Tool and run **`database/schema.sql`**. It refuses to run as any other role, so the owner role owns everything it creates. It is safe to re-run and never deletes rows.
5. **For a demo only**, with the same `delavandis_owner` connection, run **`database/seed-demo.sql`**: four sample staff with weekly hours, and sample bookings for the past and coming week, all marked `is_demo` and tagged "Demo" in `/admin`. Re-running it replaces the sample bookings with a fresh set around today.

Without any staff, the booking page shows no free times. Add staff in `/admin/staff`, or run the demo seed.

To remove demo data later (as `delavandis_owner`):

```sql
delete from public.appointments where is_demo;
delete from public.staff where is_demo;
```

### 2. Add the connection strings

Add these to `.env.local` (placeholders are already there), with the passwords you set in step 1.3:

| Variable | Value | Exposed to the browser? |
| --- | --- | --- |
| `DATABASE_URL_PUBLIC` | `postgresql://delavandis_anon:PASSWORD@localhost:5432/de_lavandis` | No, server only |
| `DATABASE_URL_ADMIN` | `postgresql://delavandis_admin:PASSWORD@localhost:5432/de_lavandis` | No, server only |
| `SITE_URL` | The public address, e.g. `https://delavandis.com` (optional) | No, server only |
| `NOTIFY_PROVIDER` | Which text message sender to use (optional; see "Text messages") | No, server only |
| `NOTIFY_CRON_SECRET` | A long random string, 24+ characters (optional; see "Text messages") | No, server only |
| `CLIENT_IP_HEADER` | `cf-connecting-ip` when behind Cloudflare; otherwise leave unset | No, server only |

- If a password contains `@ : / ? # % $` or spaces, URL-encode it inside the connection string (for example `@` becomes `%40`, `#` becomes `%23`) and wrap the whole value in double quotes.
- The app checks each connection on first use and refuses it if it signs in as the wrong role, or as any role with superuser or bypass-RLS rights. Never put the `postgres` account in these variables.
- The `NEXT_PUBLIC_SUPABASE_*` and `SUPABASE_SERVICE_ROLE_KEY` variables are no longer used by anything; you can delete them from `.env.local`.

Until the database values are set, the public pages render with built-in fallback content, booking explains that it isn't connected, and `/admin` shows a setup message.

### 3. Create your dashboard account

```bash
npm run admin:create
```

It asks for your name, email and a password (at least 10 characters, typed hidden) and creates the first **owner** account. Sign in at `/admin` with that email and password, then add everyone else from **Team and sign-ins**. `ADMIN_PASSWORD` is no longer used; you can delete it from `.env.local`.

### 4. Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000. The owner dashboard is at http://localhost:3000/admin.

The service worker is off in dev. To test PWA behaviour, use a production build. Stop `npm run dev` first: both use the `.next` folder, and running them together corrupts it.

```bash
npm run build
npm start
```

## Tests

Everything runs against a **throwaway** PostgreSQL database that the tests create and delete themselves. Your own `de_lavandis` database is never touched.

```bash
npm run lint
npm run typecheck
npm run test:sql   # roles, permissions, booking rules, multi-service, concurrency (about 30 s)
npm run test:e2e   # builds the app into .next-test and drives it in a browser (about 2 min)
npm test           # both test suites
```

- Locally, the tests start a temporary PostgreSQL cluster with the binaries in `C:\Program Files\PostgreSQL\18\bin` (set `PG_BIN` to use another folder), on a random port, and remove it afterwards.
- The browser tests use your installed Microsoft Edge on Windows, or Chrome elsewhere (`E2E_BROWSER_CHANNEL` overrides). They build into `.next-test`, so a running `npm run dev` is not disturbed.
- In CI (`.github/workflows/ci.yml`) the tests use a PostgreSQL 18 service container. They only accept an existing server through `TEST_PG_SUPERUSER_URL` when `TEST_PG_DISPOSABLE=1` confirms it may be wiped.

## Deploying, backups and monitoring

**[docs/cloudflare.md](docs/cloudflare.md)** puts the site live on your domain through Cloudflare Tunnel, from this PC or a server, with no ports opened. **[docs/production.md](docs/production.md)** is the step-by-step guide: a pre-launch checklist, hosting (one small Linux server running the site and PostgreSQL 18 is recommended), HTTPS, scheduled reminder texts, backups and restores, monitoring, updates, and a security checklist. Ready-made files are in [`deploy/`](deploy): the systemd services and timers, the Caddy configuration and the settings template.

- `npm run backup`: the whole database to `backups/` as one checked file, keeping the newest 14. It connects as `delavandis_owner` using PostgreSQL's password file, never a password in a script. Set `BACKUP_PING_URL` to be alerted if backups stop.
- `npm run restore -- --file <backup> --into <new name> --user postgres`: restores into a **new** database only; it refuses the live one and any that already exists.
- `GET /api/health`: `200` when the site reaches its database as both the public site and the dashboard, `503` otherwise, for an uptime monitor.
- Server errors are logged as single JSON lines, without query strings and with customers' private links blanked out (`instrumentation.ts`).

The backup and restore tests (`tests/sql/backup-restore.test.mjs`) back up a test database, restore it, and check the copy has the same data, functions, permissions and row-level security.

## Security

- Every response carries a content-security policy limited to the site itself, Unsplash photos and Google Maps embeds, plus HSTS, `nosniff`, no framing, a strict referrer policy and a permissions policy (`next.config.ts`). The `X-Powered-By` header is off.
- **Spam bookings:**
  - One phone number may hold at most a set number of upcoming bookings (default 3, under **Settings**). The database enforces it inside the booking transaction, and treats `981-857 1406` and `+977 9818571406` as the same number. Beyond it, customers are asked to call.
  - Each connection may make 10 booking attempts and 300 availability lookups per 15 minutes (`BOOKING_RATE_LIMIT`, `AVAILABILITY_RATE_LIMIT`). The counts are kept in the server's memory, which suits one server; with several servers, move them to shared storage.
  - The booking form has a hidden field that people never see; requests that fill it in are refused.
  - Phone verification by SMS code is the next layer, once an SMS provider is chosen.
- `npm audit` reports no known vulnerabilities. Next.js 15 bundles an older PostCSS; `package.json` overrides it to the patched 8.5 line.
- The database roles and their limits are described under Setup.

## Admin access

Everyone who uses the dashboard has their own account (`admin_users`), managed by owners under **Team and sign-ins**.

| Role | Can |
| --- | --- |
| Owner | Everything: bookings, services, staff and hours, settings, the team and their access |
| Staff | See the overview (without revenue) and bookings, and mark bookings completed, no-show or cancelled |

- **Passwords** are at least 10 characters and stored only as scrypt hashes. Owners set a temporary password for new people, who change it under **Your account**.
- **Sessions** last 12 hours and are stored in the database; the browser holds only a random token. Signing out, changing a password, turning someone's access off or demoting them ends their sessions immediately.
- **Lockout:** 5 wrong passwords lock an account for 15 minutes, and one connection is limited to 20 failed sign-ins per 15 minutes. Error messages don't reveal whether an email has an account.
- There is always at least one active owner: the database refuses to demote or switch off the last one, and owners can't remove their own owner access.
- **Forgotten password or locked out:** on the computer that runs the site, `npm run admin:create -- --email you@example.com --reset` sets a new password, unlocks the account and signs it out everywhere.
- Every admin page and server action checks the session and role on the server; the dashboard's database connection (`delavandis_admin`) is used only on the server.

## Content still to replace

- **Photography**: all images are Unsplash demonstration photos (`lib/content.ts`), and the site says so. Replace them with the salon's own work.
- **About page story**: draft copy, labelled on the page (`app/(site)/about/page.tsx`).
- **Testimonials** (`lib/content.ts`): supplied earlier in the project. Confirm each is a real, consented review, or replace them with reviews from Google.
- **Google rating** (4.7 from 171 reviews) is as shown on the Google Maps listing in November 2026. Update it when it changes.
- **Services and prices** match those supplied for the salon. Edit them in `/admin/services`.
- **Privacy policy and booking terms** (`lib/legal.ts`): a draft written for this site. Have them reviewed before launch.

## Project layout

```
app/
  (site)/          public pages, sharing the header and footer in (site)/layout.tsx
    book/actions.ts   server actions: availability and booking
  admin/           owner dashboard; layout.tsx is the login gate and shell
    _actions/      server actions per area: appointments, services, staff, settings
  manifest.ts, sw.ts, globals.css (design tokens)
components/
  site/            header, footer, arch image, gallery viewer
  booking/         the booking flow, one component per step
  admin/           dashboard components
  ui/              shadcn/ui primitives (Base UI)
lib/
  booking.ts       validation schemas, Nepal-time helpers, error messages
  services.ts, settings.ts, content.ts, phone.ts
  db.ts            server-only PostgreSQL pools (delavandis_anon, delavandis_admin)
  public-data.ts   server-only public reads: services and settings
  admin-auth.ts, admin-gate.ts, admin-data.ts   server-only
database/local-setup.sql, database/schema.sql, database/seed-demo.sql   local PostgreSQL (active)
tests/sql, tests/e2e, tests/support                                      test suites and the throwaway-database helper
.github/workflows/ci.yml                                                 CI: lint, types, SQL and browser tests
supabase/schema.sql, supabase/seed-demo.sql                             Supabase versions (reference)
```

## Notes

- All dates and times are the salon's local time (Asia/Kathmandu), whatever timezone the server runs in.
- Bookable times follow the opening hours and slot interval in `/admin/settings`, and each person's hours in `/admin/staff`.
- Prices are stored on each appointment when it's booked, so later price changes don't alter past bookings.
- `npm run dev` and `npm run build` use webpack, because `@serwist/next` doesn't support Turbopack.
- The legacy `bookings` and `loyalty_transactions` tables exist only in Supabase projects that ran earlier versions; the local database never creates them.
