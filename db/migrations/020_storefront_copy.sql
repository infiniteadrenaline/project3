-- Editable copy for the current editorial storefront. Kept separate from
-- operational restaurant details and visual theme tokens.
alter table restaurants
  add column if not exists storefront_content jsonb not null default '{}'::jsonb;
