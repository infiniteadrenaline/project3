-- Richer dishes and photo galleries.
--
-- Two gaps motivated this:
--
--   * A dish carried a single `image_url`, so an owner could only paste a link
--     to a photograph hosted elsewhere. Restaurants photograph their own food,
--     so dishes need uploaded images, several of them, in a chosen order.
--   * A dish was name/description/price/category. A guest deciding what to eat
--     wants ingredients and allergens; a kitchen wants prep notes. Those are
--     nullable because a simple dish must stay quick to create.
--
-- The gallery is its own table rather than an array on `menu_items` so ordering
-- is a plain integer, a removal is a delete, and the primary photo is a column
-- with a unique index instead of a convention inside JSON.
--
-- `image_url` is kept. It is still the primary image for existing rows and the
-- column every read path already uses, so nothing has to migrate or backfill;
-- the gallery writes its primary photo into it, and the two cannot disagree
-- because both are set in the same transaction.

alter table menu_items
  add column if not exists short_description text,
  add column if not exists long_description text,
  add column if not exists ingredients text,
  add column if not exists allergens text,
  add column if not exists dietary_info text,
  add column if not exists preparation_notes text;

-- Descriptions are prose shown on a detail page; the bound keeps one runaway
-- paste from bloating every menu response.
alter table menu_items
  add constraint menu_items_short_description_len check (short_description is null or length(short_description) <= 300),
  add constraint menu_items_long_description_len check (long_description is null or length(long_description) <= 4000),
  add constraint menu_items_ingredients_len check (ingredients is null or length(ingredients) <= 2000),
  add constraint menu_items_allergens_len check (allergens is null or length(allergens) <= 1000),
  add constraint menu_items_dietary_info_len check (dietary_info is null or length(dietary_info) <= 1000),
  add constraint menu_items_preparation_notes_len check (preparation_notes is null or length(preparation_notes) <= 2000);

-- Uploaded dish photos.
--
-- Bytes live in the same row but no read path selects them: the menu joins only
-- id, sort_order and is_primary, and the serve route is the one query that pulls
-- `bytes`. Keeping them together avoids a second table with a 1:1 join.
create table if not exists menu_item_images (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  menu_item_id  uuid not null references menu_items(id) on delete cascade,
  content_type  text not null check (content_type in ('image/png', 'image/jpeg', 'image/webp', 'image/gif')),
  bytes         bytea not null,
  byte_size     integer not null check (byte_size > 0 and byte_size <= 3145728),
  sort_order    integer not null default 0,
  is_primary    boolean not null default false,
  created_at    timestamptz not null default now()
);

create index if not exists menu_item_images_item_idx
  on menu_item_images (menu_item_id, sort_order);

-- At most one primary photo per dish. A partial unique index enforces it in the
-- database rather than trusting every write path to demote the previous one.
create unique index if not exists menu_item_images_primary_idx
  on menu_item_images (menu_item_id) where is_primary;

-- Eight photographs is the stated limit. Enforced here so a script or a future
-- client cannot exceed it, not only the upload form.
create or replace function menu_item_images_limit() returns trigger as $$
begin
  if (select count(*) from menu_item_images where menu_item_id = new.menu_item_id) >= 8 then
    raise exception 'A dish can have at most 8 images.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists menu_item_images_limit_trigger on menu_item_images;
create trigger menu_item_images_limit_trigger
  before insert on menu_item_images
  for each row execute function menu_item_images_limit();
