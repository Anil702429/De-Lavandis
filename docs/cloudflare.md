# Going live through Cloudflare

Cloudflare puts your domain in front of the site: HTTPS, protection from attacks, and no
router or firewall changes. The site itself still runs on Node.js with your PostgreSQL;
Cloudflare doesn't host it.

**Recommended: Cloudflare Tunnel.** A small Cloudflare program (`cloudflared`) on the
machine running the site makes an outgoing connection to Cloudflare, and visitors reach
the site through it. Nothing on your network is opened to the internet, and it's free.

It works the same from **this Windows PC** (quickest, section A) or a **server you rent**
(more reliable, section B). Start with the PC if you like, and move later; the domain and
Cloudflare settings stay the same.

> **Not recommended:** Cloudflare Pages or Workers. They can't run this app as it is: it
> keeps a database connection pool, sends text messages in the background, and needs the
> database reachable from Cloudflare. That would be a rewrite, not a setting.

## What you need first (you)

1. **A domain**, for example `delavandis.com.np` or `delavandis.com`. Buy `.com` and most
   others from any registrar (Cloudflare sells them too). `.com.np` domains are free for
   Nepali businesses from Mercantile (register.com.np), with company documents.
2. **A free Cloudflare account** at https://dash.cloudflare.com.
3. **Add the domain to Cloudflare** (Add a domain → Free plan). Cloudflare gives you two
   nameservers; set them at your registrar instead of the registrar's own. It can take a
   few hours; Cloudflare emails you when the domain is active.

## A. Live from this Windows PC

The site is only up while this PC is on and online. Before relying on it, set Windows to
never sleep (Settings → System → Power → Screen and sleep: **Never** when plugged in),
and keep backups going (`docs/production.md`, section 5).

### 1. Settings

Add to `.env.local` (keep the database lines as they are):

```
SITE_URL=https://your-domain
CLIENT_IP_HEADER=cf-connecting-ip
```

`CLIENT_IP_HEADER` makes the booking limits and the sign-in lockout use the visitor
address Cloudflare reports, which visitors can't fake. Set it **only** when the site is
behind Cloudflare.

### 2. Build and start the site

In PowerShell, in the project folder:

```powershell
npm run build
```

```powershell
npm run serve
```

Check http://localhost:3000 works, then stop it (Ctrl+C). `npm run serve` listens on this
PC only (127.0.0.1), so it can be reached from the internet **only** through Cloudflare.
Don't use `npm run dev` for the live site.

**Start it automatically** (so it survives restarts): open Task Scheduler → Create Task.

- General: name `De Lavandis site`; **Run whether user is logged on or not** (Windows asks
  for your Windows password when you save; type it there yourself).
- Triggers: **At startup**.
- Actions: Start a program. Program: `C:\Program Files\nodejs\node.exe`.
  Arguments: `node_modules\next\dist\bin\next start -H 127.0.0.1 -p 3000`.
  Start in: `C:\Users\Administrator\Desktop\de-lavandis`.
- Settings: untick **Stop the task if it runs longer than**; tick **If the task fails,
  restart every 1 minute**.

Right-click the task → Run, and check http://localhost:3000 again.

After updating the code later: `npm run build`, then restart the task (End, then Run).

### 3. Create the tunnel

1. Cloudflare dashboard → **Zero Trust** (first visit: choose a team name and the Free
   plan) → **Networks → Tunnels → Create a tunnel** → **Cloudflared** → name it
   `de-lavandis`.
2. Choose **Windows**. Cloudflare shows an install command containing your tunnel's
   token: run it yourself in PowerShell **as Administrator**. It installs `cloudflared` as
   a Windows service that starts with the PC. The token is a password for your tunnel:
   don't paste it into chats or files.
3. **Public hostname**: Domain = your domain, leave subdomain empty, Service type
   **HTTP**, URL `localhost:3000`. Save. Add a second one with subdomain `www`, same
   service.

Open `https://your-domain`: the site, with HTTPS, through Cloudflare.

### 4. Cloudflare settings that matter

In the Cloudflare dashboard for your domain:

- **SSL/TLS → Edge Certificates**: **Always Use HTTPS** on. (Tunnel traffic is already
  encrypted, so the SSL mode doesn't matter here.)
- **Security → WAF → Custom rules → Create**: name `Private paths`, field **URI Path**,
  operator **equals**, value `/api/notifications/run`, action **Block**. Reminders are sent
  from this PC (step 5), never from the internet.
- **Turn off** Rocket Loader (Speed → Optimization) and Email Address Obfuscation
  (Scrape Shield). Both inject scripts that the site's security policy blocks.
- Leave caching at the defaults. Cloudflare doesn't cache pages by default, which is what
  booking, the dashboard and customers' private links need. Don't add "Cache Everything"
  rules.

### 5. Reminder texts (once a text provider is connected)

Set `NOTIFY_CRON_SECRET` in `.env.local` to a long random value (40+ characters), restart
the site task, then in Task Scheduler → Create Task:

- Trigger: Daily, repeat every **5 minutes** for a duration of **Indefinitely**.
- Action: Program `powershell.exe`, Arguments
  `-NoProfile -ExecutionPolicy Bypass -File "C:\Users\Administrator\Desktop\de-lavandis\scripts\notify-run.ps1"`.

### 6. Monitoring

Point an uptime monitor (UptimeRobot, Better Stack) at `https://your-domain/api/health`.
You'll know within minutes if the PC, the internet connection or the database goes down.

## B. Live from a rented server, with Cloudflare

More reliable: no dependence on this PC's power or internet. Follow `docs/production.md`
to set up the server, with two changes:

- **Skip Caddy** and the firewall rules for ports 80 and 443. Instead, install
  `cloudflared` on the server and create the tunnel as in A.3, choosing **Debian/Ubuntu**:
  the same public hostnames, Service `http://localhost:3000`. The server then needs only
  SSH open.
- In `/etc/de-lavandis.env` set `SITE_URL=https://your-domain` and
  `CLIENT_IP_HEADER=cf-connecting-ip`.

Then A.4 and A.6 apply as written; reminders use `deploy/notify-run.timer`.

(Using Cloudflare's orange-cloud DNS proxy in front of Caddy also works, but then the
server's ports 80 and 443 should accept only Cloudflare's IP ranges, or visitors could
bypass Cloudflare and fake their address. The tunnel avoids that entirely.)

## Checklist

- [ ] Domain active on Cloudflare.
- [ ] `SITE_URL` and `CLIENT_IP_HEADER=cf-connecting-ip` set; site built and running with
      `npm run serve` or the startup task (never `npm run dev`).
- [ ] Tunnel healthy (Zero Trust → Tunnels shows **Healthy**); both hostnames open the site.
- [ ] Always Use HTTPS on; the `/api/notifications/run` block rule on; Rocket Loader and
      Email Obfuscation off.
- [ ] Book a test appointment on the live address, check it in the dashboard, then cancel it.
- [ ] Backups running and copied off the machine; uptime monitor on `/api/health`.
