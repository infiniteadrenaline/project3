-- Correction pass: staff conversation ownership, restaurant timezone, and
-- removal of reservation automation.
--
-- Reservations are staff-confirmed only. There is no capacity model and no
-- auto-confirm setting: a booking stays 'pending' until an employee decides.

-- 1. Conversation ownership.
-- Unclaimed threads are visible to everyone on shift; claiming takes ownership
-- so two waiters do not answer the same guest.
alter table conversations
  add column assigned_staff_id uuid references staff_users(id) on delete set null,
  add column assigned_at timestamptz;

create index conversations_assigned_idx on conversations (restaurant_id, assigned_staff_id);

-- 2. Restaurant timezone.
-- Reservation times are wall-clock times at the restaurant, so they must be
-- interpreted in the restaurant's zone rather than the server's (UTC on Vercel).
alter table restaurants
  add column timezone text not null default 'UTC';

-- 3. Drop the automatic-confirmation setting.
-- Existing auto-confirmed bookings keep their status; only the switch goes.
alter table restaurants drop column auto_confirm_reservations;
