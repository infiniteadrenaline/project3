# Osteria Lumina — restaurant guest & operations app

A working restaurant application for a single restaurant, built so a second
location is a configuration change rather than a rewrite.

Guests browse the menu, message the floor, request and track reservations, and
order both before arriving and from the table by scanning a QR code. Staff get
one operations view: an inbox, a reservation queue, an order board, and a
kitchen display. Managers configure the restaurant from inside the app.

- **Customer site:** `/`
- **Staff operations:** `/staff` (sign in at `/staff/login`)
- **Management:** `/manager` (menu, team, tables, hours, restaurant settings)

## Stack and why

| Choice | Reason |
| --- | --- |
| Next.js 15 App Router + React 19 | One deployable unit for UI and API, server components for fast mobile first paint, Vercel-native. |
| TypeScript + Zod | The same schemas validate requests at the edge and type the domain layer, so a client cannot invent prices or statuses. |
| PostgreSQL (`pg`) | Relational data with real constraints (unique order numbers, foreign keys, `check` clauses). Serverless-friendly on Neon/Supabase/Vercel Postgres. |
| Opaque session tokens in Postgres | Staff, customer, and guest sessions are revocable rows, not just a signed cookie. Tokens are stored only as SHA-256 hashes. |
| Polling the activity log | Real-time without extra infrastructure. Clients hold a cursor over an append-only table; works on serverless where a WebSocket server would not survive. |

No payment provider is wired in on purpose. Orders carry a `payment_status` that
defaults to `unpaid`; nothing in the app ever claims money changed hands.

## Getting started

```bash
npm install
cp .env.example .env.local     # then set DATABASE_URL
npm run db:reset               # migrate + seed the demo restaurant
npm run dev                    # http://localhost:3000
npm test                       # workflow tests, needs a running server
```

Seeded accounts (password `Lumina!2026`):

| Email | Role |
| --- | --- |
| `manager@osterialumina.com` | manager |
| `waiter@osterialumina.com` | waiter |
| `kitchen@osterialumina.com` | kitchen |

`npm test` needs a server to drive. Either `npm run dev` in another terminal, or
`npm run build && npm run start`, then `BASE_URL=http://localhost:3000 npm test`.

## Environment variables

| Variable | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | yes | Postgres connection string. Use the pooled URL on Vercel. |
| `DATABASE_SSL` | no | `require` for managed Postgres. Defaults to on when `NODE_ENV=production`. |
| `APP_URL` | recommended | Absolute origin used in QR codes and links. Falls back to the request host. |
| `IMAGE_HOSTS` | no | Comma-separated hosts allowed for menu and hero images. Defaults to `images.unsplash.com`. Manager forms reject any other host, so the optimizer and the validator never disagree. |
| `RESTAURANT_SLUG` | no | Which restaurant this deployment serves. Defaults to `osteria-lumina`. |
| `SEED_MANAGER_EMAIL` / `SEED_MANAGER_PASSWORD` | seed only | Bootstrap manager for `db:seed`. |
| `RATE_LIMIT_DISABLED` | no | Set to `1` in test environments only. |

Session cookies are `httpOnly`, `sameSite=lax`, and `secure` in production.

## Architecture

```
app/
  (site)/            customer site: home, menu, order, chat, reserve, my visits, /t/[token]
  staff/(app)/       authenticated operations: overview, messages, orders, kitchen, reservations
  staff/login/       staff sign-in
  manager/           manager-only: menu, team, tables, hours, restaurant settings
  api/               route handlers, all server-authorised
lib/
  auth.ts            sessions, password hashing, identity resolution
  orders.ts          pricing, order lifecycle, numbering
  reservations.ts    reservation lifecycle and timing rules
  menu.ts            menu assembly
  events.ts          activity log (real-time cursor)
  validation.ts      Zod schemas shared by every write path
  db.ts              pooled pg client + transactions
db/
  migrations/        SQL schema
  seed.ts            demo restaurant, menu, tables, staff
tests/
  workflows.test.ts  end-to-end HTTP tests against a real database
```

Every operational table carries `restaurant_id`. Every query filters on it, and
the staff session determines which id a request may use — a manager at one
restaurant can never read another's rows.

### Identity model

Three kinds of caller, resolved per request in `lib/auth.ts`:

- **Staff** — email + password, bcrypt hash, row in `sessions`. Carries a role.
  Accounts are `pending`, `active`, or `disabled`; only `active` can act.
- **Customer** — optional account, same session mechanics.
- **Guest** — a random token in a cookie, minted the first time a visitor writes
  anything (a message, an order, a booking). That token is the ownership key, so
  a guest can follow their own order without an account, and the record can be
  claimed later if they sign up.

## Database schema

| Table | Purpose |
| --- | --- |
| `restaurants` | Identity, contact details, branding, reservation and ordering settings. |
| `opening_hours` | Seven rows per restaurant, one per weekday. |
| `staff_users` | Employees with role (`manager`/`waiter`/`kitchen`) and status. |
| `customers` | Optional guest accounts. |
| `menu_categories`, `menu_items` | The menu, with price, image, availability, dietary tags. |
| `menu_option_groups`, `menu_options` | Customisation (size, extras) with min/max selects and price deltas. |
| `tables` | Physical tables, each with a unique `qr_token`. |
| `reservations` | Booking with status, party size, notes, staff decision trail. |
| `orders`, `order_items` | Order header plus immutable line snapshots (name, unit price, chosen options). |
| `conversations`, `messages` | Threads with one `unread_for_staff` flag and a preview for the inbox. |
| `activity_events` | Append-only log with a `bigserial` cursor that powers live updates. |
| `sessions` | Hashed opaque tokens for staff, customers, and guests. |
| `audit_log` | Who changed what, including failed sign-in attempts for lockout. |

Line items store **snapshots**, not references, so a price change or a deleted
dish never rewrites an order that already happened.

## Application routes

Customer: `/`, `/menu`, `/order`, `/chat`, `/reserve`, `/my`, `/t/[token]`
(QR landing that pins the order to a table).

Staff: `/staff/login`, `/staff` (overview), `/staff/messages`,
`/staff/orders`, `/staff/kitchen`, `/staff/reservations`.

Manager: `/manager` (menu), `/manager/team`, `/manager/tables`,
`/manager/hours`, `/manager/settings`.

## API

Public reads: `GET /api/restaurant`, `GET /api/menu`, `GET /api/tables`,
`GET /api/reservations/availability`.

Guest writes (identified by session cookie, so guests never need an account):
`POST /api/conversations`, `GET|POST /api/conversations/[id]/messages`,
`POST /api/orders`, `GET /api/orders`, `POST /api/reservations`,
`GET /api/reservations`, `GET /api/events`.

Staff (role-checked server-side on every call):
`GET /api/staff/dashboard`, `GET /api/staff/conversations`,
`POST /api/staff/conversations/[id]`, `GET /api/staff/orders`,
`POST /api/staff/orders/[id]`, `GET /api/staff/reservations`,
`POST /api/staff/reservations/[id]`.

Manager only: `GET|PATCH /api/manager/restaurant`, `GET /api/manager/hours`,
`PATCH /api/manager/hours`, `GET|POST /api/manager/menu`,
`POST /api/manager/menu/categories`, `PATCH|DELETE /api/manager/menu/categories/[id]`,
`POST /api/manager/menu/items`, `PATCH|DELETE /api/manager/menu/items/[id]`,
`GET|POST /api/manager/staff`, `PATCH /api/manager/staff/[id]`,
`GET|POST /api/manager/tables`, `PATCH|POST|DELETE /api/manager/tables/[id]`,
and `GET /api/qr?data=…` for printable table codes.

## Authentication and permissions

Passwords are bcrypt hashes. Sessions are 32-byte random tokens; the database
stores only their SHA-256 digest, so a leaked dump cannot be replayed. Every
mutating route re-resolves the caller and re-checks the role — the UI's hidden
buttons are convenience, never the control.

| Capability | Waiter | Kitchen | Manager |
| --- | --- | --- | --- |
| Read dashboard, orders, reservations | ✓ | ✓ | ✓ |
| Reply to guests, confirm/seat/complete bookings | ✓ | — | ✓ |
| Accept and close orders | ✓ | — | ✓ |
| Move orders through preparing → ready | ✓ | ✓ | ✓ |
| Menu, team, tables, hours, settings | — | — | ✓ |

Kitchen staff cannot accept or close orders, and the test suite asserts that.

## Reservation workflow

1. Guest asks in chat whether there is room, or opens `/reserve` directly.
2. Staff check the floor — the app does not model table capacity. Staff judgement
   is the source of truth, as specified.
3. Guest submits: name, contact, date, time, party size, notes. Timing is
   validated against the restaurant's lead time, maximum party size, and booking
   horizon.
4. Staff `confirm`, `reject`, or later `seat` / `complete` / `cancel`. A rejection
   requires a note, and the guest sees it.
5. Statuses: `pending → confirmed → seated → completed`, with `rejected` and
   `cancelled` as terminal branches. Every transition is checked against a table
   of allowed moves, so a rejected booking cannot silently become confirmed.

## Ordering workflow

Two entry points, one order model. `channel` records which:

- **`advance`** — order before arriving, with an expected `arrival_time` so the
  kitchen can time preparation. May be linked to a reservation id.
- **`dine_in`** — order from the table; the QR token `/t/[token]` resolves the
  table and the order is stamped with its label.
- **`takeaway`** — collection, no table.

Lifecycle: `submitted → accepted → preparing → ready → completed`, with
`rejected` and `cancelled` as side exits. Transition permissions differ: only
waiter/manager can accept or complete, kitchen can move accepted orders through
preparing and ready.

Prices are computed on the server from the menu tables, including option deltas.
A client-submitted total is ignored — the test suite sends a fake total and
asserts it is discarded. Order numbers come from a per-restaurant row lock so
concurrent submissions cannot collide.

Guests see each step on `/my` (and `/order` right after submitting) because the
polling cursor refreshes their order list the moment staff change a status.

## Messaging workflow

A guest opens `/chat`, which creates a conversation on first message and stores
a cookie token. Staff see it in `/staff/messages`, with the guest's name, the
unread count, and the last message preview. Replies flip the unread flag and
append an event; the guest's client picks it up on its next poll. Staff can work
several threads side by side on a tablet, with a two-pane layout on wide screens
and a list-then-thread layout on phones.

## Real-time updates

`activity_events` is an append-only log. Clients call `GET /api/events?since=<id>`
and receive everything newer than their cursor, then advance the cursor. Staff
poll every 3–5 s; the inbox polls faster while a thread is open.

Guest feeds are filtered server-side to record ids the caller already owns — an
order, a booking, or their own conversation. A guest cannot learn that another
table exists by watching the feed.

## Deployment

The build reads no database and needs no secrets, so a deploy cannot fail on
build-time data access. The runtime needs Postgres and four settings.

1. Create a Postgres database. Neon, Supabase and Vercel Postgres all work; on
   Neon use the **pooled** connection string (the host containing `-pooler`).
2. In Vercel → Settings → Environment Variables set:

   | Variable | Value |
   | --- | --- |
   | `DATABASE_URL` | pooled Postgres connection string |
   | `DATABASE_SSL` | `require` |
   | `APP_URL` | the real deployment origin, e.g. `https://osteria-lumina.vercel.app` |
   | `RESTAURANT_SLUG` | `osteria-lumina` (or your slug) |
   | `IMAGE_HOSTS` | comma-separated image hosts, e.g. `images.unsplash.com` |
   | `PGPOOL_MAX` | `3` (see the connection note below) |

   `SEED_MANAGER_EMAIL` and `SEED_MANAGER_PASSWORD` are only read by `db:seed`,
   not by the running app.

3. Apply the schema and seed once, from your machine, against the production
   database:

   ```bash
   DATABASE_URL='postgresql://…' DATABASE_SSL=require npm run db:migrate
   DATABASE_URL='postgresql://…' DATABASE_SSL=require \
     SEED_MANAGER_EMAIL=you@restaurant.com SEED_MANAGER_PASSWORD='a-real-password' \
     npm run db:seed
   ```

4. Deploy, then sign in at `/staff/login` and open `/manager` to replace the
   seeded details, hours, menu, tables and staff accounts.

Print table QR codes from `/manager/tables`. Each code points at `/t/<token>`,
so a guest who scans it orders to the right table without typing a number.

### Things that bite on Vercel

- **`APP_URL` decides what printed QR codes point at.** It falls back to the
  request origin, so preview deployments still work, but behind a proxy that can
  resolve to the wrong host. Set it explicitly before printing table cards.
- **`IMAGE_HOSTS` is read at build time** by `next.config.ts` to build the image
  allowlist, so changing it needs a redeploy, not just an env-var edit.
- **Connections.** Each serverless instance opens its own pool, and dashboards
  poll `/api/events` every 4 seconds. With the default `PGPOOL_MAX=10` a few
  open tabs can exhaust a free-tier connection limit, so keep it at `3` and use
  the pooled URL.
- **Rate limiting is per instance and in-memory** (`lib/api.ts`). On serverless
  it throttles abuse only loosely. It is a speed bump, not a guarantee; put
  Vercel's firewall or a shared store in front of it if that matters.
- **Do not point `npm test` at the deployment.** The suite writes real rows; it
  refuses non-loopback hosts for that reason. If you ever do, run
  `scripts/clear-test-data.ts --apply` afterwards.
- **Free-tier Postgres sleeps.** The first request after idling is slow. That is
  the database waking, not a cold start bug.

## Testing

`tests/workflows.test.ts` drives the real HTTP API against a real database. It
covers menu reads, two-way messaging, cross-guest isolation, the full
reservation lifecycle with rejection rules, advance and dine-in ordering,
server-side pricing despite a tampered client total, kitchen-vs-floor permission
boundaries, invalid transitions, concurrent order numbering, employee
provisioning and deactivation, settings propagation to the public site, and the
event feed's per-guest scoping.

```bash
npm run typecheck
npm run build
BASE_URL=http://localhost:3000 npm test
```

The suite writes real rows, so it refuses to run against anything but a
loopback address. Pointing it at a deployed instance would push fake tickets
onto the floor's board; set `ALLOW_REMOTE_TESTS=1` only when that database is
disposable.

Even locally it leaves orders, conversations, reservations and staff accounts
behind. `scripts/clear-test-data.ts` removes them by the fixed guest names and
`@example.com` addresses the tests use, so it never touches real records:

```bash
npx tsx scripts/clear-test-data.ts          # report what it would delete
npx tsx scripts/clear-test-data.ts --apply  # delete it
```

Run it after a local suite, and before handing the database to the restaurant.

## Deliberate non-goals

No payment integration, until the restaurant settles how it takes money. No
table-capacity engine — staff confirm bookings by hand, which is the honest
representation of how the floor actually runs. No multi-tenant sign-up flow or
billing; the schema is restaurant-scoped so a second location is possible, but
the product stays focused on the first one.
