-- Osteria Lumina — initial schema.
-- Multi-tenant-ready: every operational row carries restaurant_id. The first
-- deployment uses a single restaurant row (slug: 'osteria-lumina').

create extension if not exists "pgcrypto";

create table restaurants (
  id              uuid primary key default gen_random_uuid(),
  slug            text not null unique,
  name            text not null,
  tagline         text,
  description     text,
  cuisine         text,
  price_range     text,
  phone           text,
  email           text,
  address_line1   text,
  address_line2   text,
  city            text,
  postal_code     text,
  maps_url        text,
  hero_image_url  text,
  logo_text       text,
  accent_color    text not null default '#c2410c',
  -- reservation settings
  reservation_slot_minutes integer not null default 30,
  max_party_size  integer not null default 12,
  min_lead_minutes integer not null default 0,
  max_advance_days integer not null default 60,
  auto_confirm_reservations boolean not null default false,
  accepts_orders  boolean not null default true,
  order_lead_minutes integer not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table opening_hours (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  weekday       smallint not null check (weekday between 0 and 6), -- 0 = Sunday
  opens_at      time,
  closes_at     time,
  is_closed     boolean not null default false,
  note          text,
  unique (restaurant_id, weekday)
);

-- Staff accounts. Created by a manager, or self-requested and then approved.
create table staff_users (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  email         text not null,
  name          text not null,
  password_hash text not null,
  role          text not null check (role in ('manager','waiter','kitchen')),
  status        text not null default 'pending' check (status in ('pending','active','disabled')),
  created_at    timestamptz not null default now(),
  last_login_at timestamptz,
  unique (restaurant_id, email)
);
create index staff_users_email_idx on staff_users (lower(email));

-- Customer accounts (optional). Guests can browse and message with a session.
create table customers (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  email         text not null,
  name          text not null,
  phone         text,
  password_hash text not null,
  created_at    timestamptz not null default now(),
  unique (restaurant_id, email)
);
create index customers_email_idx on customers (lower(email));

create table menu_categories (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  name          text not null,
  description   text,
  sort_order    integer not null default 0,
  is_active     boolean not null default true
);
create index menu_categories_restaurant_idx on menu_categories (restaurant_id, sort_order);

create table menu_items (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  category_id   uuid not null references menu_categories(id) on delete restrict,
  name          text not null,
  description   text,
  price_cents   integer not null check (price_cents >= 0),
  image_url     text,
  is_available  boolean not null default true,
  is_featured   boolean not null default false,
  dietary_tags  text[] not null default '{}',
  sort_order    integer not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index menu_items_restaurant_idx on menu_items (restaurant_id, category_id, sort_order);

-- Customization options, e.g. "Milk choice" (required, pick 1) or "Extras" (pick many).
create table menu_option_groups (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  menu_item_id  uuid not null references menu_items(id) on delete cascade,
  name          text not null,
  min_select    integer not null default 0 check (min_select >= 0),
  max_select    integer not null default 1 check (max_select >= 1),
  sort_order    integer not null default 0,
  check (max_select >= min_select)
);

create table menu_options (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  group_id      uuid not null references menu_option_groups(id) on delete cascade,
  name          text not null,
  price_delta_cents integer not null default 0,
  is_available  boolean not null default true,
  sort_order    integer not null default 0
);

create table tables (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  label         text not null,
  zone          text,
  seats         integer not null default 2,
  qr_token      text not null unique,
  is_active     boolean not null default true,
  unique (restaurant_id, label)
);

create table reservations (
  id             uuid primary key default gen_random_uuid(),
  restaurant_id  uuid not null references restaurants(id) on delete cascade,
  customer_id    uuid references customers(id) on delete set null,
  guest_session_token text,
  guest_name     text not null,
  guest_email    text not null,
  guest_phone    text,
  party_size     integer not null check (party_size > 0),
  reservation_date date not null,
  reservation_time time not null,
  notes          text,
  status         text not null default 'pending'
                 check (status in ('pending','confirmed','rejected','seated','completed','cancelled')),
  table_id       uuid references tables(id) on delete set null,
  decided_by     uuid references staff_users(id) on delete set null,
  decided_at     timestamptz,
  staff_note     text,
  access_token   text not null unique,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index reservations_restaurant_date_idx on reservations (restaurant_id, reservation_date desc);
create index reservations_customer_idx on reservations (customer_id);

create table orders (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  customer_id   uuid references customers(id) on delete set null,
  guest_session_token text,
  reservation_id uuid references reservations(id) on delete set null,
  order_number  integer not null,
  channel       text not null check (channel in ('advance','dine_in','takeaway')),
  guest_name    text not null,
  guest_email   text,
  guest_phone   text,
  table_id      uuid references tables(id) on delete set null,
  table_label   text,
  arrival_time  timestamptz,
  notes         text,
  subtotal_cents integer not null default 0,
  status        text not null default 'submitted'
                check (status in ('submitted','accepted','preparing','ready','completed','rejected','cancelled')),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid','paid_at_venue','void')),
  payment_method text,
  reject_reason text,
  access_token  text not null unique,
  accepted_by   uuid references staff_users(id) on delete set null,
  accepted_at   timestamptz,
  ready_at      timestamptz,
  completed_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (restaurant_id, order_number)
);
create index orders_restaurant_status_idx on orders (restaurant_id, status, created_at desc);
create index orders_customer_idx on orders (customer_id);

create table order_items (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  order_id      uuid not null references orders(id) on delete cascade,
  menu_item_id  uuid references menu_items(id) on delete set null,
  name_snapshot text not null,
  unit_price_cents integer not null,
  quantity      integer not null check (quantity > 0),
  notes         text,
  options_snapshot jsonb not null default '[]'::jsonb
);
create index order_items_order_idx on order_items (order_id);

-- Conversations: one per customer thread. A guest may hold several.
create table conversations (
  id             uuid primary key default gen_random_uuid(),
  restaurant_id  uuid not null references restaurants(id) on delete cascade,
  customer_id    uuid references customers(id) on delete set null,
  guest_session_token text,
  guest_name     text,
  guest_email    text,
  subject        text,
  status         text not null default 'open' check (status in ('open','closed')),
  unread_for_staff boolean not null default true,
  last_message_at timestamptz not null default now(),
  last_message_preview text,
  created_at     timestamptz not null default now()
);
create index conversations_restaurant_idx on conversations (restaurant_id, last_message_at desc);
create index conversations_guest_idx on conversations (guest_session_token);
create index orders_guest_idx on orders (guest_session_token);
create index reservations_guest_idx on reservations (guest_session_token);

create table messages (
  id              uuid primary key default gen_random_uuid(),
  restaurant_id   uuid not null references restaurants(id) on delete cascade,
  conversation_id uuid not null references conversations(id) on delete cascade,
  sender_type     text not null check (sender_type in ('customer','staff','system')),
  sender_name     text not null,
  staff_user_id   uuid references staff_users(id) on delete set null,
  body            text not null,
  created_at      timestamptz not null default now()
);
create index messages_conversation_idx on messages (conversation_id, created_at);

-- Append-only activity log powering real-time staff/customer updates.
create table activity_events (
  id            bigserial primary key,
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  channel       text not null, -- e.g. 'orders', 'reservations', 'messages', 'menu'
  entity_id     uuid,
  kind          text not null,
  payload       jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now()
);
create index activity_events_restaurant_idx on activity_events (restaurant_id, id desc);

-- Sessions for staff and customers. Opaque random tokens, hashed at rest.
create table sessions (
  id            uuid primary key default gen_random_uuid(),
  token_hash    text not null unique,
  subject_type  text not null check (subject_type in ('staff','customer','guest')),
  staff_user_id uuid references staff_users(id) on delete cascade,
  customer_id   uuid references customers(id) on delete cascade,
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  guest_token   text,
  user_agent    text,
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null
);
create index sessions_expiry_idx on sessions (expires_at);

create table audit_log (
  id            bigserial primary key,
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  staff_user_id uuid references staff_users(id) on delete set null,
  action        text not null,
  entity        text,
  entity_id     uuid,
  detail        jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now()
);
