# Repository notes

Osteria Lumina — Next.js 15 App Router + TypeScript + Postgres restaurant app.
See `README.md` for architecture, schema, workflows and deployment.

## Commands

```bash
npm run db:migrate            # apply db/migrations in order (checksummed, idempotent)
npm run db:migrate -- --reset # drop schema, re-apply everything
npm run db:seed               # seed demo restaurant (skips if it exists; --force to rebuild)
npm run db:reset              # migrate + seed
npm run typecheck
npm run build
npm run start                 # then: BASE_URL=http://localhost:3000 npm test
npx tsx scripts/clear-test-data.ts --apply   # remove rows the test suite created
```

`npm test` drives the real HTTP API against a real database, so a server must be
running. It refuses non-loopback hosts unless `ALLOW_REMOTE_TESTS=1`.

## Things worth knowing before editing

- **The guest site lives at `/restaurant`, not `/`.** `/` is the platform
  landing page and must render with no restaurant in the database. Anything that
  links to a guest page needs the prefix. If you add a guest route, it goes under
  `app/(site)/restaurant/`.
- **Tenant resolution** is `getCurrentRestaurant()` in `lib/restaurant.ts`,
  driven by `RESTAURANT_SLUG`. The guest site still assumes one restaurant per
  deployment; the path prefix is where a `/r/[slug]` variant would slot in.
- **Staff sign-in resolves the restaurant from the account**, not from the
  deployment, because `staff_users.email` is unique per restaurant. Two
  restaurants sharing an email is a 409, never a silent pick.
- **Owner accounts are separate from staff.** `lib/platform-auth.ts`, its own
  cookie and the `platform_accounts` / `platform_sessions` tables. Creating a restaurant copies the owner's
  password hash into a `manager` row so they can use `/manager` immediately.
- **Provisioning creates no demo data.** New restaurants are genuinely empty:
  seven closed `opening_hours` rows and one manager, nothing else.
- **Post-login redirects go through `lib/redirects.ts`.** Never trust `?next=`
  directly; the helper enforces same-origin and a path-boundary prefix check.
- **QR URLs include the prefix**: `${appUrl}/restaurant/t/${qr_token}`. Printed
  codes from the manager page embed this, so changing the guest prefix means
  changing it there too.
- **Server is the source of truth.** Prices are recomputed from menu tables
  (client totals are discarded), order/reservation transitions are checked
  against an allowed-move table, and every route re-checks the role server-side.
  Never rely on a frontend check.
- **Restaurant wall clock, not server time.** `lib/timezone.ts` converts between
  a named IANA zone (`restaurants.timezone`) and instants. Never build a date
  with `new Date('2026-05-04T19:30')` — Vercel runs UTC and the booking shifts.
- **`lib/page-guard.ts` redirects, never throws.** Throwing in a server component
  renders Next's 500 error page. A denied role is redirected to a board it can
  use (kitchen → `/staff/kitchen`, others → `/staff`).
- **Role gating.** Kitchen sees orders and the kitchen board only; conversations
  and reservations are waiter/manager. Enforced in both API routes and pages,
  plus the nav in `StaffShell.tsx`.
- **Guest identity.** A random token in an httpOnly cookie, hashed at rest.
  `claimGuestHistory` moves guest rows onto a new/existing account at
  signup/login inside one transaction, guarded so a stale token cannot steal
  another customer's records.
- **Conversation ownership.** First-come claim (`409` if taken), owner-or-manager
  release, manager takeover. Replying auto-claims. The UI mirrors the API: a
  waiter viewing another's thread sees the notice and no composer; only managers
  get the Take over button.
- **Slug fields are slugified per keystroke.** `toSlug()` in
  `app/owner/new/NewRestaurantForm.tsx` deliberately keeps a trailing hyphen;
  trimming it on every keypress swallows the separator mid-word. The trailing
  hyphen is removed once, on submit, because the server rejects it.
- **Cleaning test data.** `scripts/clear-test-data.ts` matches guests by name and
  staff by email pattern, so new tests must add their fixtures to those lists or
  rows survive cleanup.
- **Seed password.** Manager password defaults to `Lumina!2026` unless
  `SEED_MANAGER_PASSWORD` is set; the seed prints what it actually used.

## Migrations

Files are applied in filename order and hashed into `schema_migrations`.
Editing an already-applied file throws by design — add a new migration instead.

## Local Postgres in this sandbox

The sandbox has no Postgres running by default, and `.env.local` points at
`127.0.0.1:5432`. With no listener every auth endpoint returns the same opaque
`500 internal_error`, which reads like a logic bug rather than a dead database.
Confirm connectivity with `npm run db:migrate` before debugging any handler.

Passwordless `sudo` and `/usr/bin/docker` are available. A working local server:

```bash
sudo apt-get install -y postgresql postgresql-contrib
sudo -u postgres /usr/lib/postgresql/17/bin/initdb -D /tmp/pgdata -U postgres
sudo -u postgres /usr/lib/postgresql/17/bin/pg_ctl -D /tmp/pgdata \
  -l /tmp/pglog.txt -o "-p 5432 -k /tmp" start
# then create the role/db named in DATABASE_URL over TCP, since the default
# socket path differs from the initdb cluster's:
sudo -u postgres psql -h 127.0.0.1 -c "create role lumina login password '...' superuser;"
sudo -u postgres psql -h 127.0.0.1 -c "create database lumina owner lumina;"
```

The cluster lives in `/tmp`, so it disappears when the sandbox resets. Re-running
`db:migrate` and `db:seed` restores the demo restaurant from scratch.
