-- Removing a restaurant from an owner's active workspace should not erase
-- orders, reservations, conversations or audit history. Archive it instead.
alter table restaurants add column if not exists archived_at timestamptz;
create index if not exists restaurants_active_slug_idx
  on restaurants (slug) where archived_at is null;
create index if not exists restaurants_owner_archived_idx
  on restaurants (owner_account_id, archived_at, created_at desc);
