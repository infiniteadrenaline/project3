import { ok, route } from '@/lib/api';
import { restaurantFromRequest } from '@/lib/restaurant';
import { queryOne } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Resolves a scanned QR token to a table so the ordering flow can prefill it. */
export const GET = route(async (req) => {
  const restaurant = await restaurantFromRequest(req);
  const token = new URL(req.url).searchParams.get('token');
  if (!token) return ok({ table: null });
  const table = await queryOne<{ id: string; label: string; zone: string | null; seats: number; is_active: boolean }>(
    'select id, label, zone, seats, is_active from tables where restaurant_id = $1 and qr_token = $2',
    [restaurant.id, token],
  );
  if (!table || !table.is_active) return ok({ table: null });
  return ok({ table: { label: table.label, zone: table.zone, seats: table.seats, token } });
});
