-- A design system a restaurant can actually express itself with.
--
-- Migration 007 gave owners three colours, two fonts and three layouts. That is
-- enough to tint a template, not enough to look like a different restaurant.
-- This migration widens the vocabulary in four directions:
--
--   * Colour roles, not just three swatches: surface, text, border and a
--     secondary accent, so a palette can be composed rather than guessed.
--   * Independent typography for headings, body and accents, with a scale
--     multiplier, weight and letter-spacing, so a site can be quiet and
--     editorial or loud and condensed from the same components.
--   * Surface and button treatments (flat, elevated, outlined, soft; square,
--     rounded, pill) plus an optional background texture.
--   * Composition: an ordered list of homepage sections, and a presentation
--     style per component (menu, dish page, events, hours, gallery, nav).
--
-- Everything is additive and defaulted to today's appearance, so every
-- existing restaurant renders exactly as it does now until an owner changes
-- something. `design_preset` records which starting point was chosen; it is a
-- label for the picker, never a constraint — every token stays editable.
--
-- Colours are nullable on purpose. NULL means "derive it from the primary and
-- background", which is what lets a preset work without also storing six
-- derived values, and lets `resolveTheme` keep improving the derivation without
-- a backfill. Only the roles an owner explicitly overrides are stored.

alter table restaurants
  -- Colour roles. NULL = derived in lib/theme.ts.
  add column if not exists surface_color text,
  add column if not exists text_color text,
  add column if not exists border_color text,
  add column if not exists secondary_color text,

  -- Typography. Independent per role, because a display serif over a grotesque
  -- body is the single biggest lever on how a site feels.
  add column if not exists accent_font text not null default 'inter',
  add column if not exists type_scale numeric(3,2) not null default 1.00,
  add column if not exists heading_weight integer not null default 600,
  add column if not exists heading_tracking numeric(4,2) not null default -0.02,
  add column if not exists heading_case text not null default 'none',
  add column if not exists body_size numeric(3,2) not null default 1.00,

  -- Surfaces, buttons and decoration.
  add column if not exists surface_treatment text not null default 'elevated',
  add column if not exists button_style text not null default 'solid',
  add column if not exists button_shape text not null default 'rounded',
  add column if not exists media_shape text not null default 'rounded',
  add column if not exists nav_style text not null default 'solid',
  add column if not exists texture text not null default 'none',

  -- Composition. `sections` (007) is the on/off map; this is the order they
  -- appear in, so the owner controls the narrative rather than only visibility.
  add column if not exists section_order jsonb not null default
    '["actions", "featured", "events", "about", "hours", "dineIn"]'::jsonb,

  -- Per-component presentation. One row per component keeps this readable and
  -- lets each have its own CHECK, instead of a single opaque jsonb blob.
  add column if not exists menu_style text not null default 'cards',
  add column if not exists dish_layout text not null default 'editorial',
  add column if not exists gallery_style text not null default 'strip',
  add column if not exists featured_style text not null default 'cards',
  add column if not exists events_style text not null default 'list',
  add column if not exists hours_style text not null default 'calendar',

  -- Which starting point the owner picked. Purely descriptive: a label for the
  -- picker, never a constraint. 'custom' is the honest default for a restaurant
  -- provisioned before this feature, which has the 007 look and no preset.
  add column if not exists design_preset text not null default 'custom';

-- Colour roles accept only #rrggbb, like the existing three, because these are
-- interpolated into inline CSS custom properties.
alter table restaurants
  add constraint restaurants_surface_color_hex check (surface_color is null or surface_color ~ '^#[0-9a-fA-F]{6}$'),
  add constraint restaurants_text_color_hex check (text_color is null or text_color ~ '^#[0-9a-fA-F]{6}$'),
  add constraint restaurants_border_color_hex check (border_color is null or border_color ~ '^#[0-9a-fA-F]{6}$'),
  add constraint restaurants_secondary_color_hex check (secondary_color is null or secondary_color ~ '^#[0-9a-fA-F]{6}$');

-- Typography bounds. The scale multiplies a component's own size, so a runaway
-- value would blow the layout apart; these keep it within a usable band.
alter table restaurants
  add constraint restaurants_type_scale_range check (type_scale between 0.80 and 1.30),
  add constraint restaurants_body_size_range check (body_size between 0.85 and 1.25),
  add constraint restaurants_heading_weight_valid check (heading_weight in (400, 500, 600, 700, 800)),
  add constraint restaurants_heading_tracking_range check (heading_tracking between -0.06 and 0.16),
  add constraint restaurants_heading_case_valid check (heading_case in ('none', 'upper'));

-- Presentation allowlists. Each mirrors a union in lib/theme.ts and a Zod enum
-- in lib/settings-admin.ts; the renderer only ever receives a value all three
-- have accepted.
alter table restaurants
  add constraint restaurants_surface_treatment_valid
    check (surface_treatment in ('flat', 'elevated', 'outlined', 'soft')),
  add constraint restaurants_button_style_valid
    check (button_style in ('solid', 'soft', 'outline', 'underline')),
  add constraint restaurants_button_shape_valid
    check (button_shape in ('square', 'rounded', 'pill')),
  add constraint restaurants_media_shape_valid
    check (media_shape in ('square', 'rounded', 'arch')),
  add constraint restaurants_nav_style_valid
    check (nav_style in ('solid', 'transparent', 'centered')),
  add constraint restaurants_texture_valid
    check (texture in ('none', 'grain', 'dots', 'lines')),
  add constraint restaurants_menu_style_valid
    check (menu_style in ('cards', 'editorial', 'bare')),
  add constraint restaurants_dish_layout_valid
    check (dish_layout in ('editorial', 'immersive', 'compact')),
  add constraint restaurants_gallery_style_valid
    check (gallery_style in ('strip', 'mosaic', 'stack')),
  add constraint restaurants_featured_style_valid
    check (featured_style in ('cards', 'spotlight', 'list')),
  add constraint restaurants_events_style_valid
    check (events_style in ('list', 'cards', 'poster')),
  add constraint restaurants_hours_style_valid
    check (hours_style in ('calendar', 'list')),
  add constraint restaurants_design_preset_valid
    check (design_preset in ('custom', 'editorial', 'social', 'refined', 'urban', 'heritage'));

-- ---------------------------------------------------------------------------
-- Dish slugs
-- ---------------------------------------------------------------------------

-- A dish page needs a stable, readable address: /r/<slug>/menu/<dish-slug>.
-- Derived from the name so owners never type one, but stored so a rename does
-- not silently break a link someone shared. Unique per restaurant, not
-- globally: two tenants may both serve "tiramisu".
alter table menu_items
  add column if not exists slug text;

-- Backfill existing rows. Two dishes with the same name in one restaurant are
-- real (a lunch and dinner portion, say), so a collision gets a numeric suffix
-- rather than failing the migration. `row_number()` over the same ordering the
-- menu already uses keeps the result deterministic and reproducible.
with base as (
  select id,
         restaurant_id,
         sort_order,
         coalesce(
           nullif(
             trim(both '-' from regexp_replace(lower(name), '[^a-z0-9]+', '-', 'g')),
             ''
           ),
           'dish'
         ) as stem
    from menu_items
),
numbered as (
  select id,
         restaurant_id,
         stem,
         row_number() over (partition by restaurant_id, stem order by sort_order, id) as seq
    from base
)
update menu_items m
   set slug = case when n.seq = 1 then n.stem else n.stem || '-' || n.seq end
  from numbered n
 where m.id = n.id
   and m.slug is null;

alter table menu_items
  alter column slug set not null;

create unique index if not exists menu_items_slug_idx
  on menu_items (restaurant_id, slug);

-- ---------------------------------------------------------------------------
-- Events and experiences
-- ---------------------------------------------------------------------------

-- The brief asks a nightlife venue to be able to lead with its events and a
-- traditional one to lead with its food. That needs events to be a real,
-- managed thing rather than a line of homepage copy.
--
-- Dates are stored as plain dates plus optional wall-clock times, not instants:
-- "Friday 8pm" is what the venue means, and it must read the same to a guest in
-- another timezone. `recurring_note` covers weekly nights ("Every Friday")
-- without a recurrence engine.
create table if not exists restaurant_events (
  id             uuid primary key default gen_random_uuid(),
  restaurant_id  uuid not null references restaurants(id) on delete cascade,
  title          text not null check (length(trim(title)) between 1 and 120),
  slug           text not null,
  summary        text check (summary is null or length(summary) <= 400),
  description    text check (description is null or length(description) <= 4000),
  -- NULL start_date means "recurring, see recurring_note" and sorts last.
  start_date     date,
  end_date       date,
  starts_at      text check (starts_at is null or starts_at ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  ends_at        text check (ends_at is null or ends_at ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  recurring_note text check (recurring_note is null or length(recurring_note) <= 120),
  image_url      text,
  price_note     text check (price_note is null or length(price_note) <= 80),
  is_featured    boolean not null default false,
  is_published   boolean not null default true,
  sort_order     integer not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date >= start_date)
);

create unique index if not exists restaurant_events_slug_idx
  on restaurant_events (restaurant_id, slug);

create index if not exists restaurant_events_list_idx
  on restaurant_events (restaurant_id, is_published, start_date, sort_order);
