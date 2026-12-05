-- Website customization.
--
-- `accent_color` already existed, but it was the only design knob and the
-- public site barely used it: a saved setting the guest never sees. This
-- migration adds the rest of the branding and layout surface, and a table for
-- uploaded images so owners are not forced to paste third-party URLs.
--
-- Design tokens live in their own columns rather than one JSON blob so the
-- database can constrain them (a colour is a colour, a layout is one of a known
-- set). The exceptions are the two multi-value design choices — which homepage
-- sections show and how the menu renders — which are jsonb because they are
-- genuinely variable-length lists, not fixed fields.
--
-- Every new column has a default matching today's look, so existing
-- restaurants render exactly as they do now until an owner changes something.

alter table restaurants
  -- Branding
  add column if not exists logo_url text,
  add column if not exists tagline_visible boolean not null default true,
  add column if not exists primary_color text not null default '#c2410c',
  add column if not exists background_color text not null default '#fdfbf7',
  add column if not exists button_color text not null default '#c2410c',
  add column if not exists heading_font text not null default 'fraunces',
  add column if not exists body_font text not null default 'inter',

  -- Homepage design
  add column if not exists home_layout text not null default 'classic',
  add column if not exists hero_style text not null default 'image_overlay',
  add column if not exists hero_headline text,
  add column if not exists hero_subheadline text,
  add column if not exists menu_layout text not null default 'list',
  add column if not exists menu_columns smallint not null default 2,
  add column if not exists sections jsonb not null default
    '{"actions": true, "featured": true, "about": true, "hours": true, "dineIn": true}'::jsonb;

-- Colour columns accept only #rrggbb. The manager form validates this too, but
-- the constraint is what stops a bad value arriving from anywhere else, and it
-- is what makes it safe to interpolate a colour into a <style> block.
alter table restaurants
  add constraint restaurants_primary_color_hex check (primary_color ~ '^#[0-9a-fA-F]{6}$'),
  add constraint restaurants_background_color_hex check (background_color ~ '^#[0-9a-fA-F]{6}$'),
  add constraint restaurants_button_color_hex check (button_color ~ '^#[0-9a-fA-F]{6}$'),
  add constraint restaurants_accent_color_hex check (accent_color ~ '^#[0-9a-fA-F]{6}$');

-- Layouts are an allowlist in the database as well as the schema, so a typo
-- cannot reach the renderer and fall through to an undefined branch.
alter table restaurants
  add constraint restaurants_home_layout_valid
    check (home_layout in ('classic', 'split', 'minimal')),
  add constraint restaurants_hero_style_valid
    check (hero_style in ('image_overlay', 'solid', 'split', 'banner')),
  add constraint restaurants_menu_layout_valid
    check (menu_layout in ('list', 'grid', 'compact')),
  add constraint restaurants_menu_columns_valid
    check (menu_columns between 1 and 3);

-- Uploaded images are stored as bytes rather than on a filesystem: the app is
-- deployed to a serverless host where the filesystem is read-only and does not
-- survive a deploy. Bytea keeps uploads working with no extra service, and the
-- size is bounded by the upload route.
create table if not exists restaurant_assets (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  -- Which slot this image fills. Two rows for the same restaurant and kind
  -- cannot both be current, so the unique index below makes replacement atomic.
  kind          text not null check (kind in ('logo', 'hero')),
  content_type  text not null check (content_type in ('image/png', 'image/jpeg', 'image/webp', 'image/gif')),
  bytes         bytea not null,
  byte_size     integer not null check (byte_size > 0 and byte_size <= 3145728),
  created_at    timestamptz not null default now()
);

create unique index if not exists restaurant_assets_kind_idx
  on restaurant_assets (restaurant_id, kind);

-- Serving an asset is a read by id, which is already the primary key; no extra
-- index is needed.
