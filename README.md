# Lemon Circuit — customer & operations app

A working restaurant application, deployed first for one restaurant and built as
a platform so a second restaurant is a row in the database rather than a fork.

The repository ships with **no restaurant data**. A fresh deployment has an empty
database: no menu, no tables, no staff accounts, no demo business. The first
restaurant is created by its owner through the product, which is the only way a
restaurant can appear.

There are three audiences, each with its own front door:

| Audience | Where | What they do |
| --- | --- | --- |
| Customers | `/restaurant` → `/r/<slug>` | `/restaurant` is the directory: it lists every restaurant in the database and links each to its own storefront. The menu is public; messaging, booking and ordering need a customer account (one account works at every restaurant). |
| Staff | `/staff` (sign in at `/staff/login`) | One operations view: an inbox, a reservation queue, an order board, and a kitchen display. |
| Owners | `/owner` | Register, create a restaurant, and manage menus, staff, tables, hours and settings. |

`/` is the platform landing page. It renders on a completely empty database —
before any restaurant exists — and is the only page that assumes nothing about
tenant data.

`/restaurant` is the customer entry point and reads the `restaurants` table, so
nothing about it is hardcoded: create a restaurant through `/owner/new` and it
appears there immediately. With no rows it renders an empty state pointing at
owner registration rather than a broken page. Hours on each card are evaluated in
that restaurant's own timezone, and the whole list is two queries — one for
restaurants, one for their hours — so the directory does not become N+1 as
tenants are added.

## Stack and why

| Choice | Reason |
| --- | --- |
| Next.js 15 App Router + React 19 | One deployable unit for UI and API, server components for fast mobile first paint, Vercel-native. |
| TypeScript + Zod | The same schemas validate requests at the edge and type the domain layer, so a client cannot invent prices or statuses. |
| PostgreSQL (`pg`) | Relational data with real constraints (unique order numbers, foreign keys, `check` clauses). Serverless-friendly on Neon/Supabase/Vercel Postgres. |
| Opaque session tokens in Postgres | Owner, staff, and customer sessions are revocable rows, not just a signed cookie. Tokens are stored only as SHA-256 hashes. |
| Polling the activity log | Real-time without extra infrastructure. Clients hold a cursor over an append-only table; works on serverless where a WebSocket server would not survive. |

No payment provider is wired in on purpose. Orders carry a `payment_status` that
defaults to `unpaid`; nothing in the app ever claims money changed hands.

## Getting started

```bash
npm install
cp .env.example .env.local     # then set DATABASE_URL
npm run db:migrate             # create the schema; creates no data
npm run dev                    # http://localhost:3000
npm test                       # workflow tests, needs a running server
```

Then open:

- `http://localhost:3000/` — the platform landing page
- `http://localhost:3000/restaurant` — the customer directory, empty on a new database
- `http://localhost:3000/login/customer` — customer sign-in / sign-up
- `http://localhost:3000/staff/login` — the operations console
- `http://localhost:3000/owner/register` — create the first owner and restaurant

### Creating the first restaurant

There is no seed script, and there are no default accounts. Setup is three steps
through the UI, and every one of them is a normal, authorised action:

1. Register at `/owner/register`. This creates a platform account.
2. Create the restaurant at `/owner` (or `/owner/new`): a name, a URL slug, a
   city and a timezone. This also creates the owner's manager account, using the
   same email and password, so one set of credentials opens both the owner and
   the staff surfaces.
3. Sign in to `/manager` as that manager and fill in the restaurant: hours, menu,
   tables, and any additional staff.

Until step 2 is done the deployment is honestly empty: `/restaurant` says there
are no restaurants yet, and nothing pretends otherwise.

`npm run db:reset` drops the schema and re-applies every migration. It creates no
data either, so it is the way to get back to a clean, empty deployment.

Because it drops every table, `db:reset` refuses a database that is not on this
machine. A hosted URL (Neon, Supabase, Vercel Postgres) is rejected before
anything is touched, so a stray `db:reset` cannot empty production. Deployments
never run it anyway: they run `db:migrate`, which is additive. If you genuinely
need to reset a disposable remote database, set `ALLOW_REMOTE_RESET=1`.

`npm test` needs a server to drive, and that server must have `RATE_LIMIT_DISABLED=1`
in its own environment: the suite signs in dozens of times from one IP and the
limiter would otherwise start answering 429. Either `npm run dev` in another
terminal, or `npm run build && RATE_LIMIT_DISABLED=1 npm run start`, then
`BASE_URL=http://localhost:3000 npm test`.

## Environment variables

| Variable | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | yes | Postgres connection string. Use the pooled URL on Vercel. |
| `DATABASE_SSL` | no | `require` for managed Postgres. Defaults to on when `NODE_ENV=production`. |
| `APP_URL` | recommended | Absolute origin used in QR codes and links. Falls back to the request host. |
| `IMAGE_HOSTS` | no | Comma-separated hosts allowed for menu and hero images. Defaults to `images.unsplash.com`. Manager forms reject any other host, so the optimizer and the validator never disagree. |
| `RATE_LIMIT_DISABLED` | no | Set to `1` in test environments only. |

There are no restaurant-specific variables. Every request names its restaurant by
slug in the URL, so no deployment-wide default exists and nothing has to be
configured before the first owner registers.

Session cookies are `httpOnly`, `sameSite=lax`, and `secure` in production.

## Architecture

```
app/
  (site)/restaurant/ customer entry point: directory of every restaurant, plus the
                     legacy table QR catch-all that forwards to /r/<slug>
  (site)/r/[slug]/   one storefront per restaurant: home, menu, order, chat, reserve,
                     my visits, t/[token]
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
  migrations/        SQL schema only; no migration inserts a restaurant
tests/
  workflows.test.ts  end-to-end HTTP tests against a real database
```

Every operational table carries `restaurant_id`. Every query filters on it, and
the staff session determines which id a request may use — a manager at one
restaurant can never read another's rows.

### Identity model

Three kinds of caller, resolved per request in `lib/auth.ts` and
`lib/platform-auth.ts`:

- **Owner** — a platform-level account, independent of any restaurant. Email +
  password, bcrypt hash, own cookie and own `platform_sessions` table. An owner
  exists before a restaurant does; that is the point.
- **Staff** — email + password, bcrypt hash, row in `sessions`. Carries a role:
  `manager`, `waiter` or `kitchen`. Accounts are `pending`, `active`, or
  `disabled`; only `active` can act. Every staff session belongs to one named
  person — there is no shared login — so an accepted order or answered thread is
  always attributable. A shared *device* is modelled separately, by a
  `sessions.shared_device` flag plus an optional per-person shift PIN.
- **Customer** — a platform-level account, like an owner, but for the storefront
  side. One `customer_accounts` row works at every restaurant: the account is not
  scoped to a tenant, and a per-restaurant `customers` row is created lazily the
  first time that account books or orders at a given restaurant, so tenant data
  still hangs off a `restaurant_id` without duplicating the login.

There are no guest sessions. Messaging, booking and ordering all require a
customer account, so every conversation, reservation and order has a durable
owner that survives a cleared cookie or a new phone. The menu stays public —
browsing never asks for an account. A page that needs identity redirects to
`/login/customer?next=<path>`, and `safeNext` in `lib/redirects.ts` only honours
internal `/r/...` destinations, so `next` cannot be used as an open redirect.

### Staff roles

| Role | Capabilities |
| --- | --- |
| `waiter` | Messages, reservations, orders and preparation status. |
| `kitchen` | Orders only — the kitchen display and preparation status. No conversations, no bookings, no admin. |
| `manager` | Everything a waiter can do, plus staff, menu, tables, hours, the opening calendar and settings. |

There is deliberately no shared role. The floor tablet is an *access environment*,
not an identity: several named accounts sign in on the same browser, and the
`shared_device` flag only changes what the interface offers (a "switch operator"
control and a badge), never what a person may do.

Roles are checked server-side on every write (`lib/orders.ts` holds the order
transition table, `lib/auth.ts` the capability map). A hidden button is never the
only thing standing between a kitchen account and a reservation decision.

### Owner accounts and provisioning

An owner registers at `/owner/register` and immediately holds a session, with no
restaurant and no staff role. Creating a restaurant at `/owner/new` is a single
transaction that:

1. inserts the `restaurants` row with the owner's `owner_account_id`,
2. writes seven `opening_hours` rows that are all closed, with no opening times.
   A restaurant's trading week is a business decision the application cannot
   infer, so it does not invent one: publishing "11:00–22:00 daily" would be a
   claim the owner never made, and customers would arrive on the strength of it.
   Until real hours are entered, the manager console shows an "Opening hours are
   not set" banner and the owner console badges the restaurant, so the
   unconfigured state is visible rather than silently mirrored in a closed page,
3. creates one `staff_users` row with role `manager`, copying the owner's
   existing password hash so the owner signs into `/manager/<slug>` with the
   same credentials they already use.

Provisioning deliberately creates **no** demo data: no menu, no tables, no
orders. A new restaurant starts empty and real. The tests assert this.

A browser can hold a staff session and an owner session at the same time — the
waiter at one restaurant who owns another. `lib/restaurant-access.ts` resolves
each identity against the requested restaurant independently, so a staff cookie
belonging to a different tenant falls through to the owner check rather than
denying first. Neither identity ever authorises a restaurant it is not entitled
to; combining the two grants the union of their own rights, not more.

`staff_users.email` is unique per restaurant, not globally, so staff sign-in
resolves the restaurant from the account instead of assuming the deployment's.
When one email and password match accounts in more than one restaurant, the API
returns `409 choose_restaurant` with the list, and the login form asks which to
open. The list is only disclosed *after* the password is verified, so it cannot
be used to enumerate restaurants from an address alone.

## Database schema

| Table | Purpose |
| --- | --- |
| `restaurants` | Identity, contact details, an IANA `timezone`, reservation and ordering settings, and the owning `owner_account_id`. Also the website customization columns (palette, fonts, homepage and menu layout, per-section toggles, `logo_url`/`hero_image_url`) described under [Website customization](#website-customization). |
| `restaurant_assets` | Uploaded logo and hero images, stored as bytes in the row with a sniffed `content_type`. Scoped by `restaurant_id`. |
| `platform_accounts` | Platform-level owners, with `active`/`suspended` status. Not tied to a restaurant. |
| `platform_sessions`, `platform_login_attempts` | Owner sessions and the per-account lockout counter, kept separate from staff auth. |
| `opening_hours` | Seven rows per restaurant, one per weekday — the recurring schedule. |
| `opening_exceptions` | Per-date overrides of the weekly schedule: closed all day, or different hours, with an optional note. Unique on `(restaurant_id, date)`; always wins over `opening_hours`. |
| `restaurant_events` | Dated or recurring things worth leading with — a supper, a band, a tasting. `start_date`/`end_date` are plain `date` columns, `starts_at` is a wall clock, and `is_published` is what hides a draft from guests. |
| `staff_users` | Employees with role (`manager`/`waiter`/`kitchen`) and status, plus an optional bcrypt `pin_hash`/`pin_set_at` for shared-device sign-in. |
| `customer_accounts` | Platform-level customer logins (name, email, phone, bcrypt hash), independent of any restaurant. |
| `customers` | A customer *at one restaurant*: `restaurant_id` + `account_id`, created on first booking or order there. Keeps tenant data anchored to a `restaurant_id` without duplicating the login. |
| `menu_categories`, `menu_items` | The menu, with price, image, availability, dietary tags, plus the customer-facing `long_description`, `ingredients`, `allergens` and `dietary_info`, and the staff-only `preparation_notes`. |
| `menu_item_images` | Dish photo gallery: up to eight photos per dish, ordered by `sort_order` with exactly one `is_primary` mirrored onto `menu_items.image_url`. |
| `menu_option_groups`, `menu_options` | Customisation (size, extras) with min/max selects and price deltas. |
| `tables` | Physical tables, each with a unique `qr_token`. |
| `reservations` | Booking with status, party size, notes, staff decision trail. |
| `orders`, `order_items` | Order header plus immutable line snapshots (name, unit price, chosen options). |
| `conversations`, `messages` | Threads owned by a `customer_id`, the answering `assigned_staff_id`, an `unread_for_staff` flag, and a preview for the inbox. |
| `activity_events` | Append-only log with a `bigserial` cursor that powers live updates. |
| `sessions` | Hashed opaque tokens for staff and customers. A customer session carries `customer_account_id` with a null `restaurant_id`, because the identity is platform-wide; the restaurant is chosen per request from the slug. A staff session may carry `shared_device`, which is a hint to the UI, never a grant. |
| `audit_log` | Who changed what. Attribution is split across `staff_user_id` (shift staff) and `platform_account_id` (owners); a check constraint permits at most one, since an owner is not a staff member and crediting their edits to the mirrored staff row would misattribute a platform identity to a worker. |

Line items store **snapshots**, not references, so a price change or a deleted
dish never rewrites an order that already happened.

## Application routes

Platform: `/` (landing page, no tenant data), `/login` (the sign-in gateway).

`/login` is a router, not an authenticator: it offers the three identities —
customer, staff, owner — and sends each to its own sign-in page. Each
experience keeps a separate session cookie, so the gateway cannot merge them,
and it never posts credentials itself. It exists because the staff door used to
be reachable only from a storefront footer and the owner door only from the
landing page; both are now one link away. A `?next=` value is forwarded to each
door so a blocked worker still lands on the page they asked for.

Customer site: `/r/<slug>` plus `/r/<slug>/menu`, `/r/<slug>/menu/<dish>`,
`/r/<slug>/order`, `/r/<slug>/chat`, `/r/<slug>/reserve`, `/r/<slug>/my`,
`/r/<slug>/hours` (the next three weeks, resolved through the opening
calendar), and `/r/<slug>/t/[token]` (QR landing that pins the order to a
table).
`/login/customer` is the one customer sign-in/sign-up screen; it is not
tenant-scoped, because the account it creates works at every restaurant.
The storefront home and `/r/<slug>/menu` are public; `order`, `chat`,
`reserve` and `my` redirect to sign-in with `next`.
An unknown slug is a 404 and never falls back to another restaurant, and a
tenant API call without one is a 400 rather than a guess. `/restaurant` is the
directory of published restaurants. Legacy `/restaurant/t/<token>` codes still
forward to their table by QR token; an unknown token is a 404.

Owner: `/owner/login`, `/owner/register`, `/owner` (your restaurants),
`/owner/new` (create a restaurant).

Staff: `/staff/login`, `/staff` (overview), `/staff/messages`,
`/staff/orders`, `/staff/kitchen`, `/staff/reservations`.

Manager: `/manager/<slug>` (menu), `/manager/<slug>/team`,
`/manager/<slug>/tables`, `/manager/<slug>/hours`,
`/manager/<slug>/events`, `/manager/<slug>/calendar` (per-date exceptions),
`/manager/<slug>/settings`. `/manager` on its own forwards to the signed-in
worker's restaurant, and owners reach the same console from their dashboard.

Every manager page and API is scoped by restaurant slug in the URL and
re-authorized server-side: the caller must hold an active `manager` staff row
*or* own the restaurant through `platform_accounts.owner_account_id`. A manager
of one restaurant gets a 403 on another restaurant's slug, which is what stops
a single owner token from editing a restaurant it does not own.

### Why the customer site lives under a slug prefix

`/` had to become the platform entry point, so the customer site moved under an
explicit prefix. A route group cannot hold two `page.tsx` files at the same
path, and a hostname split (restaurant.example.com vs example.com) needs DNS and
wildcard certificates that a first deployment should not depend on. A path
prefix works on any domain, on Vercel preview URLs, and on a phone without
setup.

The prefix carries the tenant: `/r/<slug>` resolves the restaurant by slug, so
one deployment serves several restaurants and each keeps its own menu, staff,
orders and messages. Public routes take `?slug=` and scope every query by
`restaurant_id`; the customer's account is platform-wide but each read is still
scoped to the slug in the URL, so an account cannot reach another restaurant's
conversations through a guessed id. `/restaurant` remains as a redirect to the default
restaurant for links that predate the move.

## Dishes and the menu editor

A dish carries more than a name and a price. Alongside the short `description`
shown in menu lists, a dish can hold a `long_description` for the detail sheet,
`ingredients`, `allergens` and `dietary_info`, and a gallery of up to eight
photos. `preparation_notes` is the exception: it is kitchen-only, so
`getMenu` blanks it unless the caller passes `includeStaffFields`, and the
manager page is the only place that does. The public menu page serialises dish
records into the client payload, so a field left in would be readable by anyone
who opened dev tools — the filter is the security boundary, not the rendering.

Photos live in `menu_item_images`, not on the dish row, because a dish needs
several. A non-empty gallery always has exactly one `is_primary` row, and
`menu_items.image_url` is kept as a mirror of it so that list views, the
homepage and the ordering cart keep working from a single column.
`addDishImage`, `arrangeDishImages` and `deleteDishImage` each re-sync that
mirror inside their transaction; when the primary photo is deleted the next
photo is promoted, and deleting the last photo clears the mirror to null. The
star cannot be cleared on a gallery that still has photos: `primaryId: null`
keeps the current primary rather than leaving the gallery unstarred, so there
is no "has photos but no primary" state to reason about. An eighth-photo limit
is enforced by a database trigger as well as in application code, so a direct
write cannot exceed it.

`image_url` is derived, not trusted. `saveMenuItem` honours a submitted value
only when it is an external URL; a `/api/dish-images/…` value is accepted only
if it still names a photo on that dish, so a stale form cannot write a deleted
photo's URL back into the row. The editor mirrors this: removing the last photo
clears the URL field in local state too, so the round trip is consistent from
both ends.

The editor at `/manager/<slug>` lists categories and dishes with explicit
move buttons rather than drag and drop: drag is unreliable on the tablets this
console runs on, and both lists are short enough that a button is faster.
Reordering rewrites the whole `sort_order` sequence for the affected list in
one transaction, and moving a dish between categories renumbers both sides.

## Website customization

Owners and managers personalise their public site from
`/manager/<slug>/settings`. Every control there has to reach the customer page; a
setting that is stored but never rendered is worse than no setting, because the
owner believes they changed something.

### How it flows

```
restaurants row  ->  lib/theme.ts resolveTheme()  ->  ThemeSettings
                                                  |-> CSS variables (themeStyle)
                                                  |-> layout choices (layout, sections)
```

`lib/theme.ts` is the only place that interprets the stored columns. It
normalises colours (rejecting anything that is not `#rrggbb`), resolves font
keys to stacks, fills in defaults for blank columns, derives a light/dark
scheme from the background's luminance, and returns a typed `ThemeSettings`.
Both the real page and the manager preview call it, so the preview cannot drift
from the live site.

`themeStyle()` turns that into CSS custom properties (`--site-primary`,
`--site-bg`, `--site-text`, `--site-muted`, `--site-scheme`, font stacks). The
storefront layout applies them to a `.site-scope` container, and
`app/globals.css` binds the shared classes to those variables. That is what
makes a palette change repaint buttons, links, chips and cards at once instead
of only the one heading that happens to use the accent colour.

### Reaching every customer page

The theme is applied once, on the layout's `.site-scope` wrapper, so it covers
`/r/<slug>`, `/menu`, `/reserve`, `/order`, `/chat` and `/my` without any page
opting in. Two mechanisms make that work, and it is worth knowing which one a
given class uses:

1. **Token remapping.** Tailwind compiles every colour utility to
   `var(--color-*)`, so `.site-scope` rebinds those tokens to the owner's
   variables. `bg-cream-200` becomes `var(--site-border)`, `text-ink-900`
   becomes `var(--site-text)`, and so on. Any component already written with
   the platform palette is repainted with no edit.
2. **Explicit variables.** Some things do not compile to a token and are
   handled by name: opacity modifiers (`bg-cream-50/95` compiles to literal
   rgba), the `card` and `field` utilities, and `--color-white`.

`--color-white` is deliberately **not** remapped. It drives both `bg-white`
(raised cards) and `text-white` (labels on the button, text over photography),
which must move in opposite directions on a dark theme. Cards use `bg-white`
plus the `.site-scope .bg-white` rule; text that sits on a filled surface uses
one of the semantic classes below, so a light button colour gets a dark label.

| Class | Meaning |
| --- | --- |
| `site-cta` / `site-cta-soft` | Primary and secondary actions. |
| `site-selected` | The selected tab or pill — inverted against the page. |
| `site-on-fill` | A small element on the button colour (chat bubble, swatch, progress dot). |
| `site-surface`, `site-sunken`, `site-border`, `site-muted` | Raised card, inset block, divider, secondary text. |
| `site-sticky`, `site-fade-top` | Translucent bars and the gradient under a sticky one. |
| `site-input` | Text inputs and textareas. |
| `site-hover` | The faint tint behind icon buttons. |
| `site-status` + `status-<key>` | Status chips, coloured by hue. |

Status colours stay semantic. `themeStyle()` emits `--status-<key>-bg`,
`-text` and `-ring` for every status, mixed from the chosen background, so a
pending order reads amber and a rejected one red on both a cream and a
near-black page. The hue never comes from the owner's palette — a customer has to
be able to tell "confirmed" from "cancelled" at a glance.

Because these classes live outside `.site-scope`, the same `Button` component
still renders in the staff console. Every variable has a fallback to the
platform token, so without a theme the staff UI is byte-for-byte unchanged.

### What is configurable

| Setting | Effect on the customer site |
| --- | --- |
| `primary_color`, `background_color`, `button_color` | The whole palette, via CSS variables. |
| `heading_font`, `body_font` | Font stacks applied at the scope. |
| `home_layout` | `classic`, `split` or `minimal` page structure. |
| `hero_style` | `image_overlay`, `solid`, `split` or `banner`. Refines the hero on a `classic` layout; the other layouts decide their own hero. `image_overlay` shows as "Full-width photo" in the manager UI: the photo runs full width with the copy beneath it, and nothing is drawn over the image. |
| `hero_headline`, `hero_subheadline` | Copy for the hero, falling back to the restaurant name and tagline. |
| `tagline_visible` | Whether the tagline shows under the name. |
| `sections` | JSON toggles for `actions`, `featured`, `events`, `about`, `hours`, `dineIn`. A disabled section is not rendered at all. |
| `section_order` | The order homepage sections appear in. Any stored value is repaired into a full permutation of the six keys, so an order saved before a section existed still renders every section. |
| `surface_color`, `text_color`, `border_color`, `secondary_color` | Colour roles. Left NULL they are derived from the primary and background, so a preset does not have to store six derived values. |
| `accent_font` | A third font for kickers, prices and eyebrows, independent of heading and body. |
| `type_scale`, `body_size`, `heading_weight`, `heading_tracking`, `heading_case` | Typographic rhythm. `type_scale` multiplies every heading size; `heading_tracking` is in em. |
| `surface_treatment` | `flat`, `elevated`, `outlined` or `soft` — how a card separates from the page. |
| `button_style`, `button_shape` | `solid`/`soft`/`outline`/`underline`, and `square`/`rounded`/`pill`. |
| `media_shape` | `square`, `rounded` or `arch` for every dish and event photograph. |
| `nav_style` | `solid`, `transparent` or `centered`. `transparent` draws the bar in white over the hero photograph, so it is honoured on the home page only, and only when the hero actually shows a photo; every other route keeps the solid bar. |
| Defaults | New restaurants start on the house palette: gold `#b99a5d` accent and button, paper `#fbf8f1` ground, Playfair Display over DM Sans, 500 weight, square corners, outlined surfaces and a transparent home bar. `017_reference_design_defaults.sql` applies these defaults and moves any row still holding the previous defaults (terracotta `#c2410c`, Fraunces/Inter, rounded corners, elevated surfaces) onto them, leaving deliberately chosen values alone. |
| `texture` | `none`, `grain`, `dots` or `lines` over the page background. |
| `menu_style`, `dish_layout`, `gallery_style` | How the menu list, the dish page and the photo gallery are presented. |
| `featured_style`, `events_style`, `hours_style` | `cards`/`spotlight`/`list`, `list`/`cards`/`poster`, and `calendar`/`list`. |
| `design_preset` | A label for the picker, never a constraint: every token above stays editable. |
| `menu_layout`, `menu_columns` | `list`, `grid` or `compact`, and one to three columns. |
| `logo_url`, `hero_image_url` | Images uploaded through the asset endpoints. |

### Presets are whole directions, not diffs

`DESIGN_PRESETS` in `lib/theme.ts` holds five starting points — Editorial,
Social, Refined, Urban, Heritage. A preset names only the tokens that make its
direction recognisable, but applying one resets every other design token to
`DESIGN_TOKEN_DEFAULTS` first. Without that step, switching from Social to
Editorial would inherit Social's uppercase headings and dot texture, and
"apply preset" would mean "apply a preset on top of the last one". Identity
fields — name, logo, hero copy, section choices — are never touched, so picking
a preset after setting a logo does not drop the logo.

The reset happens **server-side** in `updateSettings`, not only in the form.
The form uses the same `applyPreset` helper for an instant preview, but a
preset has to mean the same thing whether it arrives from the picker or from a
script, and a client-side-only reset would leave the two disagreeing.

### Section composition

The homepage is not a fixed sequence of blocks. `page.tsx` builds each section
into a map keyed by `SectionKey` and emits them in `theme.sectionOrder`, skipping
the ones switched off. That is what lets a nightlife venue lead with its events
and a bistro lead with its food without forking the page. `resolveSectionOrder`
repairs a partial or stale stored order into a complete permutation, so a row
written before a section existed still renders everything.

Contrast is derived rather than configured: `resolveTheme` picks readable text
over the chosen background and mixes muted text toward that background, so an
owner cannot save a palette that makes the site unreadable.

`home_layout` and `hero_style` overlap — both can express "photo beside text" and
both can express "no photo". `resolveHero(layout, style)` in `lib/theme.ts` is the
single resolver, used by both the public page and the manager preview, and the
layout wins: `minimal` never shows a hero photo, `split` always places it beside
the text, and `classic` is the only layout that defers to `hero_style`. Reading
the two settings with an OR chain instead let a hero style silently override the
layout the owner had chosen.

The classic hero shows the photograph with nothing drawn over it. It used to lay
a gradient of `primary_color` over the image at up to 87% opacity, which read as a
coloured wash rather than the owner's picture. The first fix removed the colour
but kept a black gradient for legibility — still an overlay, just a greyer one.
Both are gone: the photo runs full width and the headline sits beneath it, so
there is no text to keep legible against the image and no reason to darken it.
The palette styles the rest of the page, and `primary_color` is the hero backdrop
only when no hero image is set. The regression test rejects any `linear-gradient`
or `absolute inset-0` layer in the hero, whatever its colour.

### Images

`POST /api/manager/<slug>/assets` (multipart, fields `kind` = `logo`|`hero`,
`file`) stores an image; `DELETE` with `?kind=` clears it. Uploads are validated
by **magic bytes**, not the declared `Content-Type`, because a browser's type is
attacker-controlled. The bytes are served from
`GET /api/assets/<restaurantId>/<kind>` with `X-Content-Type-Options: nosniff`
and a sandboxing CSP, so a file that somehow slipped through still cannot run
script. Bytes in the database keep the deployment to a single Vercel project
with no bucket to configure; move them to object storage if image volume grows.

### Validation and tenancy

The settings PATCH accepts a **partial** body: only the fields present are
written, so an old form or a script cannot blank out a field it did not send.
Colours must match `#rrggbb`, layouts and fonts must be known keys, and
`menu_columns` is bounded 1–3. All of it is enforced by the Zod schema in
`lib/settings-admin.ts` on the server; the form's own checks are a convenience,
not the control. The update is scoped to the caller's restaurant, so one tenant
cannot repaint another.

## API

Public reads: `GET /api/restaurant`, `GET /api/menu`, `GET /api/tables`,
`GET /api/events-public` — each takes `?slug=` to select the tenant and 404s an
unknown slug. `events-public` returns published, upcoming events only; an
unpublished event is invisible to a guest, not merely hidden in the markup.
Dish photos are served from `GET /api/dish-images/:id`.

There is no availability endpoint. The app does not model which tables are
free, so it cannot answer that question — staff do, in chat. A stub that
guessed would be worse than no answer at all.

Customer accounts: `POST /api/auth/customer/signup`, `POST /api/auth/customer/login`,
`GET /api/auth/customer/session`, `POST /api/auth/customer/logout`. Signup sets the
session cookie directly, so a new customer lands back on the page that sent them.

Owner accounts: `POST /api/auth/owner/register`, `POST /api/auth/owner/login`,
`GET /api/auth/owner/session`, `POST /api/auth/owner/logout`,
and `GET|POST /api/owner/restaurants` (list and create).

Customer writes (authenticated; the menu stays public, everything that writes an
accountable record needs a customer session):
`POST /api/conversations`, `GET|POST /api/conversations/[id]/messages`,
`POST /api/orders`, `GET /api/orders`, `POST /api/reservations`,
`GET /api/reservations`, `GET /api/events`.

Staff (role-checked server-side on every call):
`GET /api/staff/dashboard`, `GET /api/staff/conversations`,
`POST /api/staff/conversations/[id]`, `GET /api/staff/orders`,
`POST /api/staff/orders/[id]`, `GET /api/staff/reservations`,
`POST /api/staff/reservations/[id]`, `POST /api/staff/password`,
`POST /api/staff/pin` (set or clear your own shift PIN).

Auth: `POST /api/auth/staff/login` (optional `sharedDevice`),
`POST /api/auth/staff/pin` (email + shift PIN), plus the customer and owner
equivalents under `/api/auth/...`.

Manager or owner, scoped to `:slug` and authorized per restaurant:
`GET|PATCH /api/manager/:slug/restaurant` (PATCH is genuinely partial: omitted
fields keep their stored value, an explicit `''` clears a text column, and an
empty body is a `422`), `GET /api/manager/:slug/hours`,
`PATCH /api/manager/:slug/hours`,
`GET|PUT|DELETE /api/manager/:slug/calendar` (list the resolved four-week
window; upsert one date's override; clear it back to the weekly schedule),
`GET|POST /api/manager/:slug/menu`,
`POST /api/manager/:slug/menu/categories`,
`PATCH|DELETE /api/manager/:slug/menu/categories/[id]`,
`POST /api/manager/:slug/menu/items`,
`PATCH|DELETE /api/manager/:slug/menu/items/[id]`,
`POST /api/manager/:slug/menu/items/[id]/move` (change category),
`GET|POST|PATCH /api/manager/:slug/menu/items/[id]/images` (list, upload,
reorder and promote),
`DELETE /api/manager/:slug/menu/items/[id]/images/[imageId]`,
`POST /api/manager/:slug/menu/reorder` (rewrite category or dish order),
`GET|POST /api/manager/:slug/events`,
`PATCH|DELETE /api/manager/:slug/events/[id]`,
`GET|POST /api/manager/:slug/staff`, `PATCH /api/manager/:slug/staff/[id]`,
`GET|POST /api/manager/:slug/tables`,
`PATCH|POST|DELETE /api/manager/:slug/tables/[id]`,
and `GET /api/qr?data=…` for printable table codes.

## Authentication and permissions

Passwords are bcrypt hashes. Sessions are 32-byte random tokens; the database
stores only their SHA-256 digest, so a leaked dump cannot be replayed. Every
mutating route re-resolves the caller and re-checks the role — the UI's hidden
buttons are convenience, never the control.

| Capability | Waiter | Kitchen | Manager |
| --- | --- | --- | --- |
| Read order queue and kitchen board | ✓ | ✓ | ✓ |
| Reply to customers, confirm/seat/complete bookings | ✓ | — | ✓ |
| Accept and close orders | ✓ | — | ✓ |
| Move orders through preparing → ready | ✓ | ✓ | ✓ |
| Menu, team, tables, hours, calendar, settings | — | — | ✓ |

Kitchen accounts are scoped to orders. They cannot open customer conversations or
booking pages, and the API refuses those calls even if the URL is typed by hand:
`/api/staff/conversations`, the conversation detail route, and the messages and
reservations pages all require `waiter` or `manager`. The dashboard returns an
empty conversation and reservation list to kitchen accounts instead of the real
data. The test suite asserts the refusals.

A waiter has the whole floor and kitchen surface (messages, bookings, orders,
preparation) and **no** administrative rights: a floor tablet must be able to run
service without being able to hire, demote, or rewrite the menu. Because each
person has their own account, the floor tablet is a shared *device* with several
named logins rather than one shared identity — see [Shared devices](#shared-devices).

### Changing a password

Staff change their own password at `/staff/account`, which posts to
`/api/staff/password`. The route requires a live session, verifies the current
password against the stored hash, and refuses a new one identical to the old.
Success stamps `password_changed_at` and **revokes every other session for that
account** — the current one is kept so the person is not signed out mid-task.
That timestamp is what makes the revocation durable: each request compares the
session's creation time against it, so a stolen cookie stops working even though
its own row still exists.

Managers can reset a teammate's password from the team page without knowing the
old one. That path runs the same revocation, so a manager reset also signs the
employee out everywhere — resetting your *own* password keeps the session you are
using, resetting a teammate's keeps nothing.

Both paths call `changeStaffPassword` in `lib/auth.ts`, which stamps the
timestamp and revokes sessions in one transaction. They shared only the hash
helper before, which is how the manager path came to update the hash without
revoking anything: a reset was the one way to "fix" an account while leaving
whoever knew the old password signed in.

Revocation deletes the sessions that exist when the password changes, so it
cannot by itself stop a login that is already in flight. Signing in verifies the
stored hash and then inserts a session; a reset landing between those two steps
would let the login commit a session created *after* the change, which the
timestamp check accepts because its creation time is newer. `startStaffSession`
therefore re-reads the account with `select ... for update` and compares the hash
it just verified against the one in force before inserting. The reset holds that
same row lock for the whole transaction, so the two serialize: either the reset
commits first and the login is refused with `password_changed`, or the login
commits first and the reset then deletes the session it created. A disabled
account is refused on the same re-read.

### Shared devices

A floor tablet or counter terminal is shared by several people in a shift, but it
must not become a shared identity: "who accepted this order?" has to have an
answer, and a device cannot be held responsible for anything.

So the device is modelled as an *access environment*, not an account:

- Everyone keeps their own `staff_users` row and signs in as themselves. There is
  no shared role and no shared password.
- `POST /api/auth/staff/login` accepts an optional `sharedDevice` flag, stored as
  `sessions.shared_device`. It only changes the interface — a "Shared device"
  badge and a "Switch operator" link that returns to `/staff/login?switch=1`. It
  grants no capability the account did not already have.
- For speed at a busy pass, a person may set a 4–6 digit **shift PIN** at
  `/staff/account` (or a manager may issue one when creating the account).
  `POST /api/auth/staff/pin` then signs them in with *email and PIN*.

The PIN is deliberately not a weaker door:

- Email is still required. A PIN alone would let anyone holding the tablet cycle
  short codes and would reveal which ones exist.
- A wrong PIN consumes the same rate-limit budget and the same lockout counter as
  a wrong password, so guessing a PIN is not cheaper than guessing a password.
- An account with no PIN cannot use the PIN route at all.
- PINs must be unique within a restaurant, so two people cannot share one and
  muddy the attribution the whole design exists to protect.
- Setting or clearing a PIN requires the current password, so standing at an
  unlocked till is not enough to take an account over.

`startStaffSession` re-checks the password hash under a row lock for PIN sign-ins
too, so a PIN verified against a hash that changed mid-request cannot produce a
session.

### No seeded data

There is no demo or sample restaurant anywhere in the codebase or the schema.
Earlier versions seeded a fictional restaurant on `db:seed` and flagged it with a
`restaurants.is_demo` column; both are gone. Migration
`013_remove_demo_restaurant.sql` deleted that one row by slug and email and
dropped the column, and it is written to leave every owner-created restaurant
untouched.

The public directory therefore lists exactly what exists. On a new deployment it
is empty and says so, and the only way a restaurant appears is an owner creating
one through `/owner`. Nothing filters rows by a "demo" flag, because there is no
such flag to filter on.

## Events

A venue that leads with its nights should be able to say so without a second
product. `/manager/<slug>/events` is a plain list editor: title, summary,
optional long description, dates, wall-clock times, a recurring note, a price
note, a picture, and published/featured toggles. `/api/events-public?slug=`
serves only published, upcoming events to the storefront.

Dates are `YYYY-MM-DD` strings and times are wall clocks, not instants, for the
same reason reservations are: "Friday at 8" is what the venue means, and it must
read identically to a guest in another timezone. The columns are therefore cast
to text in SQL (`to_char(start_date, 'YYYY-MM-DD')`) rather than read as
`date`. The pg driver turns a `date` into a JS `Date` at server-local midnight,
which serialises as an instant and shifts the day for anyone east or west of the
server — and a `Date` cannot be rendered by React at all, which is how the
manager screen first failed.

`getUpcomingEvents` filters past one-off events but keeps an event whose
`end_date` is today or later, so a two-night run stays visible on its second
night. Events with no date (a recurring night) sort after dated ones instead of
disappearing: they are still true, just not scheduled. `limit` caps the
homepage feed; the manager list returns everything, drafts and past events
included, because that is the screen where they are edited.

## Reservation workflow

1. Customer asks in chat whether there is room, or opens `/reserve` directly.
2. Staff check the floor — the app does not model table capacity. Staff judgement
   is the source of truth, as specified.
3. Customer submits: date, time, party size, notes. Name and contact come from
   the account and are shown read-only, so a booking can never carry a contact
   the caller cannot be reached at. Timing is validated against the restaurant's
   lead time, maximum party size, and booking horizon.
4. Staff `confirm`, `reject`, or later `seat` / `complete` / `cancel`. A rejection
   requires a note, and the customer sees it.
5. Statuses: `pending → confirmed → seated → completed`, with `rejected` and
   `cancelled` as terminal branches. Every transition is checked against a table
   of allowed moves, so a rejected booking cannot silently become confirmed.

A booking is **never** confirmed automatically. Every request lands in `pending`
and waits for a person, because the app cannot see the room. There is no setting
to turn auto-confirmation on.

Dates and times are **restaurant wall-clock**, not the server's. `restaurants.timezone`
holds an IANA zone (set when the restaurant is created, e.g. `America/Los_Angeles`) and `lib/timezone.ts`
converts between that wall clock and real instants. Without it, a 19:30 booking
would be stored as 19:30 UTC — seven hours off in Portland — because Vercel runs
in UTC. The same helper decides "today" for the homepage hours and the booking
form, so a guest whose phone is in another zone still sees the restaurant's day.
A booking date is a calendar date, not an instant, so its weekday must not depend
on the visitor's zone either: `weekdayOfDate()` in the same module anchors the
date at UTC and reads `getUTCDay()`. Parsing it locally (`new Date('2026-12-08')`)
reports the previous day anywhere west of UTC, which would show a guest the
opening hours of the wrong day — or "closed" for a day the restaurant is open.

The rule extends to display and to "today". Every instant shown to a person goes
through `formatInstant(iso, timezone, opts)`; a stored wall clock goes through
`formatWallClock('19:30')`. Reaching for `toLocaleString` or `toLocaleTimeString`
renders the *device's* zone, so a manager in Chicago reading the order board sees
a 19:30 arrival as 21:30. The same mistake on the server is quieter and worse:
`current_date` in SQL is UTC, so from 4pm Pacific the "arriving today" count and
today's takings read zero through the whole dinner service. Both the staff
overview and its API pass `todayInZone(timezone)` and convert with
`completed_at at time zone $2`.

Managers set the zone under **Restaurant → Settings**; an invalid zone is
rejected on save, and creating a restaurant now requires one (migration 005
drops the old `default 'UTC'`, which silently put every new restaurant seven
hours off). Any restaurant still on UTC is flagged in the audit log as
`restaurant.timezone.needs_review` for a human to confirm — the correct zone
cannot be inferred from the stored data.

## Ordering workflow

Two entry points, one order model. `channel` records which:

- **`advance`** — order before arriving, with an expected `arrival_time` so the
  kitchen can time preparation. May be linked to a reservation id.
- **`dine_in`** — order from the table; the QR token `/r/<slug>/t/[token]` resolves the
  table and the order is stamped with its label.
- **`takeaway`** — collection, no table.

Lifecycle: `submitted → accepted → preparing → ready → completed`, with
`rejected` and `cancelled` as side exits. Transition permissions differ: only
waiter/manager can accept or complete, kitchen can move accepted orders
through preparing and ready.

Prices are computed on the server from the menu tables, including option deltas.
A client-submitted total is ignored — the test suite sends a fake total and
asserts it is discarded. Order numbers come from a per-restaurant row lock so
concurrent submissions cannot collide.

Customers see each step on `/my` (and `/order` right after submitting) because the
polling cursor refreshes their order list the moment staff change a status.

## Messaging workflow

A customer opens `/chat`; the first message creates the conversation. Staff see
it in `/staff/messages`, with the customer's name, the unread count, and the
last message preview. Replies flip the unread flag and append an event; the
customer's client picks it up on its next poll. Staff can work
several threads side by side on a tablet, with a two-pane layout on wide screens
and a list-then-thread layout on phones.

Each thread records **who is answering it**. Replying claims the thread, so the
inbox then shows that person's name to everyone else; there is also an explicit
Claim button for picking a customer up before typing. Claiming is first-come — a
second waiter who replies gets a 409 rather than talking over the first, and the
composer is replaced with "X is answering this customer" so the rule is visible
before they type. Only a manager sees the Take over button and may claim a thread
someone else holds; a waiter sees the notice and no composer. Managers can also
release any thread; a waiter can only release their own. This is the difference between two staff replying to
one customer and one staff member owning the exchange.

A thread a customer owns is private to that customer. Reads and writes go
through `conversationOwnedByViewer`, which checks the session's
`customer_account_id` against the row's `customer_id`, so a guessed conversation
id returns 404 rather than someone else's messages.

When a customer comes back later, a closed thread is
read-only. The chat screen offers **Start a new conversation**, which opens a
fresh thread instead of reloading the closed one.

## Real-time updates

`activity_events` is an append-only log. Clients call `GET /api/events?since=<id>`
and receive everything newer than their cursor, then advance the cursor. Staff
poll every 3–5 s; the inbox polls faster while a thread is open.

Customer feeds are filtered server-side to record ids the caller already owns —
an order, a booking, or their own conversation. A customer cannot learn that
another table exists by watching the feed.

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
   | `APP_URL` | the real deployment origin, e.g. `https://your-restaurant.vercel.app` |
   | `IMAGE_HOSTS` | comma-separated image hosts, e.g. `images.unsplash.com` |
   | `PGPOOL_MAX` | `3` (see the connection note below) |

   That is the whole list. There is no restaurant slug or seed credential to set:
   the first restaurant and its manager are created through the app.

3. Apply the schema once, from your machine, against the production database.
   `db:migrate` applies every file in `db/migrations` in order and records a
   checksum in `schema_migrations`; re-running it is a no-op, and editing an
   applied file is refused rather than silently ignored. It creates the schema
   and no data:

   ```bash
   DATABASE_URL='postgresql://…' DATABASE_SSL=require npm run db:migrate
   ```

   Use `db:migrate` here, never `db:reset`. The reset command drops every table
   and refuses to run against a non-local host for exactly that reason.

4. Deploy, then register at `/owner/register` and create the restaurant at
   `/owner`. Sign in to `/manager` and add hours, menu, tables and staff. This is
   the same flow a second restaurant would use later.

Print table QR codes from `/manager/<slug>/tables`. Each code points at `/r/<slug>/t/<token>`,
so a customer who scans it orders to the right table without typing a number.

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
covers menu reads, two-way messaging, cross-customer isolation, the full
reservation lifecycle with rejection rules, advance and dine-in ordering,
server-side pricing despite a tampered client total, kitchen-vs-floor permission
boundaries, invalid transitions, concurrent order numbering, employee
provisioning and deactivation, settings propagation to the public site, the
event feed's per-customer scoping, conversation claiming (including the 409 when a
second waiter tries to take a claimed thread and the manager override), kitchen
accounts being unable to reach threads or bookings, a waiter being refused admin
writes, individual accounts being attributed on the orders they accept, the shift
PIN path and its refusals, per-date calendar exceptions staying tenant-scoped,
role-restricted pages redirecting rather than erroring, the
platform landing page rendering without tenant data, each restaurant keeping its
own branding at `/r/<slug>` with no link escaping the prefix, unknown slugs 404ing,
old `/restaurant` links redirecting, public API tenant isolation, owner registration and
its validation, owner sign-in, restaurant provisioning (including that it is
empty and that the owner can then reach `/manager/<slug>`), slug uniqueness, and
that a newly provisioned restaurant sees its own empty menu rather than another
restaurant's, and that a deployment with no restaurants reports an empty
directory rather than inventing a sample business.

Two of the tests do not make a request at all, because the defects they guard
cannot be seen from the server. One checks that every `api()` call in the manager
and staff UI uses an HTTP method its route actually exports — the hours page sent
`PATCH` to a route with only `GET` and `PUT`, so every save 405'd while the API
test, which used `PUT` like the route, kept passing. The other enumerates every
`home_layout` × `hero_style` pair against `resolveHero`, since the two settings
were previously combined with an OR chain and the renderer, not the data, decided
which one won.

The hero's visual requirement is checked against the rendered page, not the
resolver, because the resolver was right while the markup was wrong: the classic
hero laid a gradient over the photograph and `resolveHero` had no opinion on that.
The test sets the primary colour to a loud pink and asserts the hero section
contains no `linear-gradient`, no `radial-gradient`, and no `absolute inset-0`
layer — so a black scrim fails it just as a coloured one does — while confirming
the palette still reaches the rest of the document.

`scripts/clear-test-data.ts` tidies the rows the suite leaves behind. Match on
the reserved `@example.com` domain, never on customer names: an earlier version
matched names like "Alpha" and "Owner" and would have deleted a real diner's
booking. It reports every match with a sample before deleting, and refuses to
delete without an interactive confirmation or an explicit `--yes`.

```bash
npm run typecheck
npm run build
RATE_LIMIT_DISABLED=1 npm run start   # in another terminal
BASE_URL=http://localhost:3000 npm test
```

The suite also guards the post-login redirect. `lib/redirects.ts` only allows
same-origin paths under a given prefix, so `?next=https://evil.com`,
`//evil.com` and `/managerx` (a prefix that is not a path boundary) all fall
back to the default. Without that check, `/manager` → `/staff/login?next=/manager`
would bounce a manager to `/staff` after signing in.

The suite writes real rows, so it refuses to run against anything but a
loopback address. Pointing it at a deployed instance would push fake tickets
onto the floor's board; set `ALLOW_REMOTE_TESTS=1` only when that database is
disposable.

Even locally it leaves orders, conversations, reservations and staff accounts
behind. `scripts/clear-test-data.ts` matches the reserved `@example.com`
addresses and the NANP fictional phone range (`555-01xx`) that the tests use,
never customer names, so a real diner called Alpha keeps their booking. Both
signals are reserved for documentation and testing, so neither can collide with
a real customer; the phone rule exists because dine-in orders legitimately
carry no email at all. Restaurants need two signals before they are eligible: a
fixture-shaped slug *and* an owner account that is positively a test account.
A slug alone is not proof — `cross-%` and `hours-%` are plausible names for a
real restaurant — and deleting one cascades to its menu, tables and orders.

Soft-deleted tables follow the same rule. `deleteTable()` deactivates rather
than removes, so a test that deletes its own table leaves the row behind, and
cleanup has to collect it. A `T1` label is not proof of ownership — a real
restaurant can have an inactive T1 that no order ever referenced, and deleting
it removes part of a real floor plan — so a table is eligible only when it is
also inside a restaurant identified as test data. Tests whose rows are
deliberately shaped like real data remove them by exact id inside a `finally`,
so a failing assertion cannot strand something cleanup is designed to ignore.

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
