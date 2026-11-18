# De Lavandis

Website and instant online booking for De Lavandis Unisex Beauty Salon & Spa, Naharchowk, Gaidakot. Installable as an app (PWA).

Built with Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, shadcn/ui with Base UI, Supabase (PostgreSQL), React Hook Form, Zod 4 and Serwist.

## What's in it

| Route | What it does |
| --- | --- |
| `/` | Home: hero, introduction, services by category, how a visit works, gallery preview, reviews, location, booking call |
| `/services` | Every bookable service by category, with price, length and a Book button |
| `/about` | Salon story and approach. **The story text is draft copy**, labelled as such on the page |
| `/gallery` | Photo grid with a full-screen viewer. **Demonstration photos from Unsplash**, labelled as such |
| `/contact` | Phone, WhatsApp, address with directions, opening hours, map |
| `/book` | Instant booking: service, date, live free times, details, confirmation with reference and calendar file |
| `/admin` | Owner dashboard: overview, bookings, services, staff and hours, settings. Not linked from the public site |

## How booking works

Customers never choose a staff member. For each service, the database knows which staff perform it (`staff_services`) and when each person works (`staff_hours`).

- `available_slots(service, date)` returns the start times when at least one qualified person is working for the whole appointment and has nothing else booked.
- `book_appointment(...)` re-checks everything, takes a PostgreSQL advisory lock for that date, assigns the least-busy free specialist and inserts the appointment, all in one transaction. Two people confirming the last free specialist at the same moment can't both succeed: one is booked, the other is told the time was just taken.
- As a last line of defence, an exclusion constraint on `appointments` makes overlapping appointments for the same staff member impossible, whatever writes them.
- Cancelling an appointment in `/admin` frees its time immediately.

The public website never reads or writes staff or appointment tables directly. It can only read active services and the settings row, and call those two functions.

## Setup

You need Node.js 20 or newer and a Supabase project.

### 1. Create the database

In the Supabase dashboard, open **SQL Editor**, then run:

1. `supabase/schema.sql`: tables, booking functions and access rules. Safe to re-run, and safe on a project that ran an earlier version: it only adds what is missing and never deletes rows. See the comment at the top of the file for what changed.
2. `supabase/seed-demo.sql`, **for a demo only**: four sample staff members with weekly hours, and sample bookings for the past and coming week. Everything it adds is marked `is_demo` and tagged "Demo" in `/admin`. Re-running it refreshes the sample bookings around today.

Without any staff, the booking page shows no free times. Add staff in `/admin/staff`, or run the demo seed.

To remove demo data later:

```sql
delete from public.appointments where is_demo;
delete from public.staff where is_demo;
```

### 2. Add your keys

Open `.env.local` and replace the placeholders. The three Supabase values are in the Supabase dashboard under **Project Settings > API**.

| Variable | Value | Exposed to the browser? |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL | Yes |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `anon` public key | Yes |
| `SUPABASE_SERVICE_ROLE_KEY` | `service_role` key | No, keep it secret |
| `ADMIN_PASSWORD` | A password for `/admin` that you choose, at least 8 characters | No, keep it secret |

Until the Supabase values are set, the public pages render with built-in fallback content, booking explains that it isn't connected, and `/admin` shows a setup message. Until `ADMIN_PASSWORD` is set, `/admin` refuses every sign-in.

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

## Deploy to Vercel

1. Push this project to a **private** GitHub repository. `.env.local` is gitignored.
2. Import it in [Vercel](https://vercel.com/new). The Next.js defaults are correct.
3. Add the four environment variables above.
4. Deploy. On a phone, choose **Add to Home Screen** (Safari) or **Install app** (Chrome).

`NEXT_PUBLIC_*` values are built in at build time, so redeploy after changing them.

## Admin access

**The `/admin` password is a demo gate.** It is one shared password, set by `ADMIN_PASSWORD` and checked in `lib/admin-auth.ts`, with no limit on guesses. Signing out doesn't invalidate a copied session cookie; changing the password does. Move to real accounts (for example Supabase Auth) before real customer data goes in. Every admin page and server action checks the session; the service role key is used only on the server.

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
  admin-auth.ts, admin-gate.ts, admin-data.ts   server-only
  supabase/        public and service-role clients
supabase/schema.sql, supabase/seed-demo.sql
```

## Notes

- All dates and times are the salon's local time (Asia/Kathmandu), whatever timezone the server runs in.
- Bookable times follow the opening hours and slot interval in `/admin/settings`, and each person's hours in `/admin/staff`.
- Prices are stored on each appointment when it's booked, so later price changes don't alter past bookings.
- `npm run dev` and `npm run build` use webpack, because `@serwist/next` doesn't support Turbopack.
- The legacy `bookings` and `loyalty_transactions` tables from earlier versions are left in the database with their data, but the app no longer uses them.
