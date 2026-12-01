# Running De Lavandis in production

How to put the site online, keep its data safe, and know when something is wrong. The
templates referred to here are in [`deploy/`](../deploy). Steps marked **you** need an
account or decision only you can make; everything else is copy-and-run.

## 1. Before launch

- [ ] Replace the demonstration photos, the About page draft and the testimonials (README, "Content still to replace").
- [ ] Have the privacy policy and booking terms (`lib/legal.ts`) checked against Nepal's Individual Privacy Act, 2075 (2018). **you**
- [ ] Check the owner account's email in `/admin/team` is right, and give each team member their own account.
- [ ] Delete test bookings made while trying things out, and decide whether to keep the demo staff and bookings (`database/seed-demo.sql` explains how to remove them).
- [ ] Use long, unique passwords for the three database roles and the dashboard accounts.
- [ ] Set up backups (section 5) and test a restore **before** the first real customer books.

## 2. Where to host it

**Recommended: one small Linux server (a VPS)**: Ubuntu 24.04, 2 GB of memory, from any provider with a data centre near Nepal (for example in India or Singapore). **you** choose the provider and create the server.

One server running both the website and PostgreSQL 18 keeps exactly the setup the app was built and tested on: the three database roles, no superuser for the app, the database never reachable from the internet. It costs a few US dollars a month.

Managed alternatives work too, with care:

- **Managed PostgreSQL** (instead of PostgreSQL on the server): it must let you create the three login roles from `database/local-setup.sql`, with the app's two never being superusers. Use its automatic backups as well as `npm run backup`.
- **Serverless hosting** of the website (Vercel and similar): the site works, but the database must then be reachable over the internet (use TLS and the provider's IP allow-list), each instance keeps its own rate-limit counts, and reminders still need the scheduled call (section 4).

The rest of this guide assumes the recommended single server.

## 3. Setting up the server

As a user with `sudo` on the new server:

```sh
# Time zone (backups at 02:30 Nepal time), firewall, updates.
sudo timedatectl set-timezone Asia/Kathmandu
sudo ufw allow OpenSSH && sudo ufw allow 80 && sudo ufw allow 443 && sudo ufw enable
sudo apt update && sudo apt upgrade -y && sudo apt install -y unattended-upgrades curl git

# PostgreSQL 18 (from the PostgreSQL project) and Node.js 24.
sudo apt install -y postgresql-common && sudo /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y
sudo apt install -y postgresql-18
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash - && sudo apt install -y nodejs

# Caddy (HTTPS): see https://caddyserver.com/docs/install#debian-ubuntu-raspbian
```

PostgreSQL listens only on the server itself by default (`listen_addresses = 'localhost'`): keep it that way. Port 5432 must never be open in the firewall.

The app, in its own user account:

```sh
sudo useradd --system --create-home --shell /usr/sbin/nologin delavandis
sudo mkdir -p /srv/de-lavandis && sudo chown delavandis: /srv/de-lavandis
sudo -u delavandis git clone <your repository> /srv/de-lavandis   # or copy the files over
cd /srv/de-lavandis
sudo -u delavandis npm ci
sudo -u delavandis npm run build
```

The database, as PostgreSQL's administrator, exactly as on your PC (README, "Setup"):

```sh
sudo -u postgres createdb de_lavandis
sudo -u postgres psql -d de_lavandis -v ON_ERROR_STOP=1 -f database/local-setup.sql
sudo -u postgres psql -d de_lavandis       # then set the three role passwords (README step 1.3)
psql -h localhost -U delavandis_owner -d de_lavandis -v ON_ERROR_STOP=1 -f database/schema.sql
```

Moving your existing data from this PC instead of starting empty: back it up here (`npm run backup`), copy the `.dump` file to the server, run `local-setup.sql` there, then restore it as a new database and make it live (section 5, "Restoring").

Settings: copy [`deploy/de-lavandis.env.example`](../deploy/de-lavandis.env.example) to `/etc/de-lavandis.env` (`chmod 600`, owned by root) and fill it in. Then the services:

```sh
sudo cp deploy/de-lavandis.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now de-lavandis
sudo -u delavandis npm run admin:create      # if you're starting with an empty database
```

## 4. Domain, HTTPS and scheduled jobs

1. **you**: point the domain's `A` record (and `www`) at the server's IP address.
2. Put the domain into [`deploy/Caddyfile`](../deploy/Caddyfile), copy it to `/etc/caddy/Caddyfile`, and `sudo systemctl reload caddy`. Caddy fetches and renews the certificate itself.
3. Reminder texts, once a provider is connected: copy `deploy/notify-run.service` and `.timer` to `/etc/systemd/system/` and `sudo systemctl enable --now notify-run.timer`. It calls the app every 5 minutes from the server itself; Caddy refuses that address from outside.

The website listens on `127.0.0.1` only. Don't open port 3000: the booking rate limits rely on the visitor address Caddy passes on, which someone connecting directly could fake.

## 5. Backups

`npm run backup` writes the whole database to `backups/de_lavandis-YYYYMMDD-HHMMSS.dump`, checks the file can be read back, and keeps the newest 14 (`--keep`, `--dir` change that). It connects as `delavandis_owner`, with the password from PostgreSQL's password file, so no password is ever in a script or a command:

- Linux: `/home/delavandis/.pgpass`, `chmod 600`
- Windows: `%APPDATA%\postgresql\pgpass.conf`

containing one line: `localhost:5432:de_lavandis:delavandis_owner:THE_PASSWORD`

**Every night, on the server:** copy `deploy/backup.service` and `.timer` to `/etc/systemd/system/`, `sudo mkdir -p /var/backups/de-lavandis && sudo chown delavandis: /var/backups/de-lavandis`, then `sudo systemctl enable --now backup.timer`.

**Every night, on this Windows PC (now, before going live):** after creating `pgpass.conf` as above, in PowerShell:

```powershell
schtasks /Create /SC DAILY /ST 02:30 /TN "De Lavandis backup" /TR "\"C:\Program Files\nodejs\node.exe\" \"C:\Users\Administrator\Desktop\de-lavandis\scripts\backup.mjs\" --dir \"C:\Users\Administrator\Documents\de-lavandis-backups\""
```

**Off the machine.** A backup on the same disk is lost with that disk. **you**: copy the backup folder daily to somewhere else: cloud storage (rclone works with Google Drive, Backblaze B2 and most others) or at least an external drive kept elsewhere. Backups contain customers' names and phone numbers: keep the copies private, and encrypted if they leave your control.

**Know they're running.** Set `BACKUP_PING_URL` (in `/etc/de-lavandis-backup.env` on the server) to a check URL from a dead-man's-switch service such as Healthchecks.io. The script calls it after every successful, checked backup, and the service emails you if a day goes by without one. **you** create the free account.

### Restoring

Test a restore once a month, and after any change to how backups are made. It takes a minute and is the only proof backups work.

```sh
npm run restore -- --file backups/de_lavandis-20261201-023000.dump --into de_lavandis_check --user postgres
```

It always restores into a **new** database, refuses to touch `de_lavandis` or any existing database, and prints what it restored ("116 bookings, 4 staff, …"). Compare that with the dashboard, then remove the check copy: `sudo -u postgres dropdb de_lavandis_check`.

To recover the live site from a backup (only when the live database is lost or damaged):

1. Restore into a new name, as above, for example `de_lavandis_restored`, and check it.
2. Stop the site: `sudo systemctl stop de-lavandis notify-run.timer`.
3. As `postgres`, keep the old database and swap the names:
   `ALTER DATABASE de_lavandis RENAME TO de_lavandis_damaged; ALTER DATABASE de_lavandis_restored RENAME TO de_lavandis;`
4. Start the site again, check it, and only later drop `de_lavandis_damaged` once you're sure.

Bookings made after the backup was taken are not in it: check the dashboard and contact those customers.

## 6. Monitoring

- **Is the site up?** **you**: add an uptime monitor (UptimeRobot, Better Stack and others have free plans) for `https://your-domain/api/health`. It answers `200 {"status":"ok"}` when the site can reach its database as both the public site and the dashboard, `503` otherwise, and reveals nothing else. Check every 5 minutes, alert by email or SMS.
- **Are backups running?** `BACKUP_PING_URL`, section 5.
- **Errors.** Every server error is written as one JSON line, `{"level":"error","type":"request_error",…}`, without query strings and with customers' private links blanked out. Read them with `journalctl -u de-lavandis --since today | grep request_error`. Most hosting log tools can alert on that text.
- **Text messages.** `/admin/settings` → Text messages to customers shows what was sent, what's waiting, and failures with the provider's reason.
- **Disk space.** `df -h` now and then; backups, logs and the database all grow. `journalctl --vacuum-time=30d` trims old logs.

## 7. Updating the site

```sh
cd /srv/de-lavandis
npm run backup -- --dir /var/backups/de-lavandis      # as delavandis: always back up first
sudo -u delavandis git pull
sudo -u delavandis npm ci && sudo -u delavandis npm run build
psql -h localhost -U delavandis_owner -d de_lavandis -v ON_ERROR_STOP=1 -f database/schema.sql
sudo systemctl restart de-lavandis
```

`schema.sql` is safe to run on every update: it only adds what's missing, never removes data, and runs as one transaction, so it either applies completely or not at all. Check the site and `/api/health` afterwards.

Regularly: `npm audit` (and update when it reports something), and `sudo apt upgrade` (unattended-upgrades applies security fixes on its own). PostgreSQL minor updates come through `apt`. A major version upgrade (18 to 19) is a planned job: back up first, and follow PostgreSQL's upgrade notes.

## 8. Security checklist

- [ ] Only ports 22, 80 and 443 open; PostgreSQL and port 3000 reachable from the server only.
- [ ] SSH with keys, password login off (`PasswordAuthentication no`), and no root login.
- [ ] `/etc/de-lavandis.env` and `.pgpass` readable by their owner only (`chmod 600`).
- [ ] The app connects as `delavandis_anon` and `delavandis_admin` only. `delavandis_owner` is for `schema.sql` and backups; the `postgres` account only for setup and restores.
- [ ] Each person has their own dashboard account; remove access the day someone leaves (`/admin/team`).
- [ ] Backups copied off the server, and a restore tested.
- [ ] `NOTIFY_ALLOW_LOG` is not set on the live server.
