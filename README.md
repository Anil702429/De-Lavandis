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

- `available_slots_multi(services[], date)` returns the start times at which **every** treatment, at its exact place in the sequence, has a qualified person who is working for that whole interval and has nothing else booked. The treatments' intervals never overlap each other, so the person chosen for one can't block another; a returned time is guaranteed to be bookable as a whole.
- `book_appointment_multi(services[], date, time, name, phone)` re-checks everything, takes a PostgreSQL advisory lock for that date, then assigns the least-busy free, qualified specialist to each treatment in turn and inserts the booking and its treatments, all in one transaction. If any treatment can't be assigned, the whole booking is rolled back: nothing is left behind. A booking never crosses midnight, so one lock per booking covers every treatment and bookings can't deadlock. Two people confirming the last free specialist at the same moment can't both succeed: one is booked, the other is told the time was just taken.
- `available_slots(service, date)` and `book_appointment(service, ...)` still work, as one-treatment versions.
- As a last line of defence, an exclusion constraint on `appointment_items` makes overlapping work for the same specialist impossible, and a trigger refuses any treatment given to someone not trained for it, whatever writes the rows.
- A booking's status applies to all its treatments: cancelling it in `/admin` frees every specialist's interval immediately, and restoring it fails as a whole if any interval has since been taken. The dashboard can change a booking's status only; it can't cancel, move or re-price one treatment on its own.

The public website connects as `delavandis_anon`, which can only read active services and the settings row, and call the availability and booking functions. It has no privileges at all on staff or booking tables. The functions run as the table owner (`SECURITY DEFINER`), so they can check staff and bookings without the public role being able to read them.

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
| `ADMIN_PASSWORD` | A password for `/admin` that you choose, at least 8 characters | No, keep it secret |

- If a password contains `@ : / ? # % $` or spaces, URL-encode it inside the connection string (for example `@` becomes `%40`, `#` becomes `%23`) and wrap the whole value in double quotes. The same quoting applies to `ADMIN_PASSWORD` if it contains `#` or `$`.
- The app checks each connection on first use and refuses it if it signs in as the wrong role, or as any role with superuser or bypass-RLS rights. Never put the `postgres` account in these variables.
- The `NEXT_PUBLIC_SUPABASE_*` and `SUPABASE_SERVICE_ROLE_KEY` variables are no longer used and can stay or go.

Until the database values are set, the public pages render with built-in fallback content, booking explains that it isn't connected, and `/admin` shows a setup message. Until `ADMIN_PASSWORD` is set, `/admin` refuses every sign-in.

### 3. Run locally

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

## Deploying

This version expects PostgreSQL on the same machine (or network) as the app. A hosted platform such as Vercel cannot reach a database on your own computer, so deploying needs a hosted PostgreSQL server with the same three roles, and the two connection strings set in the host's environment variables. `database/local-setup.sql` and `database/schema.sql` work on any PostgreSQL 15+ server where you can connect as an administrator.

## Admin access

**The `/admin` password is a demo gate.** It is one shared password, set by `ADMIN_PASSWORD` and checked in `lib/admin-auth.ts`, with no limit on guesses. Signing out doesn't invalidate a copied session cookie; changing the password does. Move to real per-person accounts before real customer data goes in. Every admin page and server action checks the session; the dashboard's database connection (`delavandis_admin`) is used only on the server.

## Content still to replace

- **Photography**: all images are Unsplash demonstration photos (`lib/content.ts`), and the site says so. Replace them with the salon's own work.
- **About page story**: draft copy, labelled on the page (`app/(site)/about/page.tsx`).
- **Testimonials** (`lib/content.ts`): supplied earlier in the project. Confirm each is a real, consented review, or replace them with reviews from Google.
- **Google rating** (4.7 from 171 reviews) is as shown on the Google Maps listing in November 2026. Update it when it changes.
- **Services and prices** match those supplied for the salon. Edit them in `/admin/services`.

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
  supabase/        earlier Supabase clients, no longer used
database/local-setup.sql, database/schema.sql, database/seed-demo.sql   local PostgreSQL (active)
supabase/schema.sql, supabase/seed-demo.sql                             Supabase versions (reference)
```

## Notes

- All dates and times are the salon's local time (Asia/Kathmandu), whatever timezone the server runs in.
- Bookable times follow the opening hours and slot interval in `/admin/settings`, and each person's hours in `/admin/staff`.
- Prices are stored on each appointment when it's booked, so later price changes don't alter past bookings.
- `npm run dev` and `npm run build` use webpack, because `@serwist/next` doesn't support Turbopack.
- The legacy `bookings` and `loyalty_transactions` tables exist only in Supabase projects that ran earlier versions; the local database never creates them.
