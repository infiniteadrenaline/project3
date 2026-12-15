# Repository notes

Next.js 15 App Router + TypeScript + Postgres restaurant app, built to be
deployed for one restaurant and extended to more. The repo ships with **no
restaurant data** and no seed script: the first restaurant is created by its owner
through `/owner`. See `README.md` for architecture, schema, workflows and
deployment.

## Commands

```bash
npm run db:migrate            # apply db/migrations in order (checksummed, idempotent)
npm run db:reset              # drop schema and re-apply every migration (local only)
npm run db:doctor             # inspect schema/migration health
npm run typecheck
npm run build
RATE_LIMIT_DISABLED=1 npm run start   # then: BASE_URL=http://localhost:3000 npm test
npx tsx scripts/clear-test-data.ts --apply   # remove rows the test suite created
```

`npm test` drives the real HTTP API against a real database, so a server must be
running, and it must be started with `RATE_LIMIT_DISABLED=1` — the suite signs in
from a single IP often enough to trip the limiter. It refuses non-loopback hosts
unless `ALLOW_REMOTE_TESTS=1`.

## Things worth knowing before editing

- **The customer site lives at `/r/<slug>`, not `/`.** `/` is the platform
  landing page and must render with no restaurant in the database. If you add a
  customer route, it goes under `app/(site)/r/[slug]/`, and every internal link
  must be built from that slug — never hardcode a particular `/r/<slug>`.
- **Tenant resolution on the customer site** is `getSiteContext(slug)` in
  `lib/site.ts`, which 404s an unknown slug (it calls Next's `notFound()`, not an
  `HttpError`). Public API routes use `restaurantFromRequest(req)`, which reads
  `?slug=` and answers 400 `restaurant_required` when it is missing. There is no
  default restaurant: guessing one would attach a customer's order or message to
  the wrong tenant.
  Client components must go through `siteApi(slug, path)` from `lib/client.ts`
  so the tenant travels with every request.
- **`/restaurant` is the customer directory**, not a storefront. It lists every
  row in `restaurants` via `listPublicRestaurants()` in `lib/restaurant.ts` and
  links each to `/r/<slug>`; there is no hardcoded name and no publish flag, so
  a newly created restaurant appears immediately. Keep it to two queries
  (restaurants, then all their hours) — a per-restaurant lookup makes the one
  page that grows with tenants into N+1. With zero rows it must render the empty
  state, not a crash.
- **`/restaurant/t/[token]` is the compatibility shim**, and the only redirecting
  route left. Printed QR codes and old bookmarks still land there; it looks the
  token up across tenants and forwards to `/r/<slug>/t/<token>`. New links must
  use `/r/<slug>`.
- **Staff sign-in resolves the restaurant from the account**, not from the
  deployment, because `staff_users.email` is unique per restaurant. Two
  restaurants sharing an email is a 409, never a silent pick.
- **Owner accounts are separate from staff.** `lib/platform-auth.ts`, its own
  cookie and the `platform_accounts` / `platform_sessions` tables. Creating a restaurant copies the owner's
  password hash into a `manager` row so they can use `/manager` immediately.
- **Nothing is seeded, and provisioning adds no demo data.** There is no
  `db/seed.ts` and no migration that inserts a restaurant. A new restaurant is
  genuinely empty: seven closed `opening_hours` rows and one manager, nothing
  else. Tests provision their own tenant through the owner API rather than
  relying on seeded rows, and `clear-test-data.ts` removes them afterwards.
- **Post-login redirects go through `lib/redirects.ts`.** Never trust `?next=`
  directly; the helper enforces same-origin and a path-boundary prefix check.
- **`/login` is a gateway, not a login.** It renders one door per identity and
  links to `/login/customer`, `/staff/login` and `/owner/login`. It reads the
  three sessions only to label each door as already signed in; it must never
  post credentials or share a cookie between experiences. Anything that needs a
  single entry point links here instead of to a role-specific page.
- **`lib/auth.ts` is server-only** (`next/headers`). A client component cannot
  import `staffCan` or any role helper. Compute the decision in the page and
  pass a plain boolean prop — the kitchen board takes `canComplete`, for
  instance. Importing it into a `'use client'` file builds, then 500s at runtime
  with a "needs next/headers" error.
- **QR URLs include the slug**: `${appUrl}/r/${slug}/t/${qr_token}`. Printed
  codes from the manager page embed this. Old codes still resolve because
  `app/(site)/restaurant/t/[token]/` looks the token up and forwards.
- **Server is the source of truth.** Prices are recomputed from menu tables
  (client totals are discarded), order/reservation transitions are checked
  against an allowed-move table, and every route re-checks the role server-side.
  Never rely on a frontend check.
- **Restaurant wall clock, not server time.** `lib/timezone.ts` converts between
  a named IANA zone (`restaurants.timezone`) and instants. Never build a date
  with `new Date('2026-05-04T19:30')` — Vercel runs UTC and the booking shifts.
- **Never format a time with `toLocale*`.** It renders the viewer's zone, so the
  staff board and order history show the wrong hour to anyone outside it. Use
  `formatInstant(iso, timezone)` for instants and `formatWallClock('19:30')` for
  stored wall clocks. Likewise never compare dates with SQL `current_date` — it
  is UTC, which is already tomorrow by 4pm Pacific; pass `todayInZone(timezone)`
  instead.
- **`lib/page-guard.ts` redirects, never throws.** Throwing in a server component
  renders Next's 500 error page. A denied role is redirected to a board it can
  use (kitchen → `/staff/kitchen`, others → `/staff`).
- **Role gating.** Three staff roles, one per person. Kitchen sees orders and the
  kitchen board only. Conversations and reservations are waiter/manager. Admin
  surfaces (menu, team, tables, hours, calendar, settings) are manager-only.
  Enforced in API routes, pages, `lib/auth.ts`'s capability map, the transition
  table in `lib/orders.ts`, and the nav in `StaffShell.tsx`.
- **There is no shared `workspace` role.** A floor tablet is a shared *device*,
  not a shared identity: `sessions.shared_device` (set by the login form's
  checkbox) only drives UI — a badge and a "switch operator" control — and grants
  nothing. Speed at the pass comes from an optional per-person shift PIN
  (`staff_users.pin_hash`), signed in with email + PIN at
  `/api/auth/staff/pin`. A wrong PIN spends the same lockout budget as a wrong
  password, and PINs are unique per restaurant so attribution stays unambiguous.
- **Switching account ends the session first.** `StaffShell` posts to
  `/api/auth/staff/logout` and *then* goes to `/staff/login?switch=1`, so the
  next person on a tablet cannot inherit the previous one. `?switch=1` must
  reach the form even with a live session, which is why that page suppresses its
  `redirect('/staff')` when the flag is set — an unconditional redirect made
  "Switch account" bounce straight back to the dashboard. The flag grants
  nothing; it only skips the redirect.
- **Opening hours have two layers.** `opening_hours` is the weekly default;
  `opening_exceptions` overrides one date and always wins. Both are resolved by
  `resolveDay`/`getAvailability` in `lib/opening-hours.ts` — never re-implement
  the precedence, and never read `opening_hours` directly in a page that shows a
  specific date.
- **The guest calendar is one component over one resolver.** The homepage and
  `/hours` both render `components/customer/OpeningCalendar.tsx`, which draws a
  month grid from `GET /api/hours?slug=&month=YYYY-MM` (read-only, no session,
  `422` on a malformed month). The first month is resolved on the server by
  `getCalendarMonth` (`lib/site.ts`) and passed in as `initial`, so the grid is in
  the HTML before hydration; later months are fetched. Month arithmetic lives in
  `lib/calendar.ts`, which is deliberately free of database imports so the client
  can share it — keep it that way. Day notes are only shown in the panel for the
  selected date, so assert them on the API payload, not the page HTML.
- **Customer identity is platform-level.** A `customer_accounts` row is not
  scoped to a restaurant; `customers` is the per-restaurant projection created on
  first booking or order there. There are **no guest sessions** — messaging,
  booking and ordering all require a customer account. A page that needs identity
  calls `requireCustomerPage` (`lib/customer-guard.ts`), which redirects to
  `/login/customer?next=<path>`; never render a form that a signed-out visitor can
  submit.
- **Conversation ownership.** First-come claim (`409` if taken), owner-or-manager
  release, manager takeover. Replying auto-claims. The UI mirrors the API: a
  waiter viewing another's thread sees the notice and no composer; only managers
  get the Take over button.
- **Slug fields are slugified per keystroke.** `toSlug()` in
  `app/owner/new/NewRestaurantForm.tsx` deliberately keeps a trailing hyphen;
  trimming it on every keypress swallows the separator mid-word. The trailing
  hyphen is removed once, on submit, because the server rejects it.
- **Cleaning test data.** `scripts/clear-test-data.ts` matches customers by the
  reserved `@example.com` domain and staff by email pattern, so new tests must add
  their fixtures to those lists or rows survive cleanup.
- **`db:reset` is destructive and refuses non-local databases.** It runs
  `drop schema public cascade`, so `assertResetAllowed()` in `db/migrate.ts`
  rejects any connection string that is not loopback unless
  `ALLOW_REMOTE_RESET=1` is set. Deployments only ever run `db:migrate`.
- **There are no default credentials.** A manager's password is whatever the
  owner chose at registration, because provisioning copies the owner's hash. No
  password is documented, generated or defaulted anywhere in the codebase.
- **Website customization goes through `lib/theme.ts`.** The stored columns in
  `restaurants` are never read directly by a page. `resolveTheme()` normalises
  them into `ThemeSettings` and `themeStyle()` turns that into CSS variables.
  The manager preview calls the same functions, so it cannot drift from the
  live site. Add a new knob there, not inline in the page.
- **The customer theme covers every page from one wrapper.** The layout puts
  `themeStyle()` on `.site-scope`, and `globals.css` rebinds the Tailwind colour
  tokens inside it, so a component written with `bg-cream-200` repaints without
  being touched. Two things fall outside that remap and need the explicit
  classes: opacity modifiers (`bg-cream-50/95` compiles to literal rgba) and
  `--color-white`, which serves both `bg-white` cards and `text-white` labels.
  Text on a filled surface should use `site-cta`, `site-on-fill` or
  `site-selected` rather than `text-white`, or a light button colour gets an
  invisible label. Check both a light and a dark palette when changing a customer
  component; the dark one is where hardcoded surfaces show up.
- **Image URLs are two kinds.** `imageUrlSchema` in `lib/image-hosts.ts` accepts
  either a relative `/api/assets/<uuid>/<kind>` path (our own uploads) or an
  absolute https URL on an `IMAGE_HOSTS` allowlist. The relative form matters:
  the settings form resubmits the stored value on the next save, so rejecting it
  makes the whole form unsavable after an upload.
- **Uploads are validated by magic bytes, not `Content-Type`.**
  `detectImageType()` in `lib/assets.ts` is the gate; a file's declared type is
  client-controlled. Assets live in Postgres as `bytea` because the deploy
  target's filesystem is read-only and does not survive a deploy.
- **Never set `Content-Type` by hand when the body is a `FormData`.** The
  browser must add the multipart boundary itself. `lib/client.ts` omits the
  header for `FormData` and reads `response.text()` before parsing, so an HTML
  error page surfaces as a real status instead of a raw `SyntaxError`.
- **`getMenu` filters staff-only columns.** `preparation_notes` is kitchen-only
  and is blanked unless the caller passes `includeStaffFields`. Only the manager
  page and `/api/manager/:slug/menu` opt in. The customer menu page serialises dish
  records into the client payload, so this filter — not the rendering — is what
  keeps kitchen notes private.
- **Dish photos are a table, `image_url` is a mirror.** A dish has up to eight
  rows in `menu_item_images`; exactly one is `is_primary`, and
  `menu_items.image_url` mirrors it so list views and the cart keep reading one
  column. Every write path re-syncs the mirror inside its own transaction.
- **`image_url` is derived, so never trust it from a client.** A non-empty
  gallery always has exactly one primary: `primaryId: null` in `PATCH
  …/images` keeps the current star rather than clearing it. `saveMenuItem`
  accepts a submitted value only if it is an external URL, or a
  `/api/dish-images/…` path that still names a photo on that dish — otherwise a
  stale form resurrects a deleted photo's URL. Mirror the same rule in the
  editor: when the gallery empties, clear the URL field in local state.
- **Cast `date` and `time` columns to text in SQL.** The pg driver returns a
  `date` as a JS `Date` at server-local midnight, which serialises as an instant
  and shifts the day for a guest in another timezone — and React cannot render
  a `Date` at all, so a server component throws. Use
  `to_char(start_date, 'YYYY-MM-DD')` / `to_char(opens_at, 'HH24:MI')`, as
  `opening-hours.ts` and `events-data.ts` do.
- **A preset must be a whole direction, not a diff.** Applying one resets every
  other design token to `DESIGN_TOKEN_DEFAULTS` first, or switching from
  Social to Editorial inherits Social's uppercase headings and texture. Do the
  reset server-side in `updateSettings`, not only in the form, so the picker and
  a script agree.
- **Do not read after a write inside the same transaction with the pool.**
  `query()` grabs a different connection, so it sees pre-commit state and
  silently returns stale rows. Return a marker from the transaction and list
  after it commits — `arrangeDishImages` does this.

## Migrations

Files are applied in filename order and hashed into `schema_migrations`.
Editing an already-applied file throws by design — add a new migration instead.
- **A CSS change can be dead on arrival if the stored row still holds the old
  value.** `app/globals.css` is only the *fallback* layer: the live `--site-*`
  variables come from `resolveTheme()`, and the columns behind them carry
  defaults set by whichever migration created them. Restyling means fixing all
  three — the CSS, the resolver fallbacks, and the column defaults plus any rows
  already written. Check what the page actually emits (`curl | grep -- --site-`)
  rather than trusting the stylesheet.

## Local verification

- **`npm run start` serves the last `npm run build`, not your edits.** The dev
  loop here is edit → `npm run build` → restart the server. A stale production
  build will happily serve the old design while every source file looks right,
  which is exactly how a "finished" restyle can render unchanged. Find the live
  listener by reading `/proc/*/cmdline`; the `next-server` entries in `ps` are
  often zombies.
- **Rate limiting lives in the server process, not the test runner.** The suite
  signs up many customers, so repeated runs trip the limiter and fail with 429
  rather than a real assertion. Start the server with `RATE_LIMIT_DISABLED=1`
  before running the tests; the flag on the test command alone does nothing.
- **A transparent nav is only legible over a photo.** The reference is one page
  with a hero image behind the bar; our header is shared by every guest route,
  and the inner pages open on paper. Honour `nav_style: transparent` on the home
  page only, and only when the hero actually renders an image.
