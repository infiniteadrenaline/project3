import { ok, readJson, route } from '@/lib/api';
import { query } from '@/lib/db';
import { createTable, tableSchema } from '@/lib/settings-admin';
import { requireRestaurantActor } from '@/lib/restaurant-access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ slug: string }> };

export const GET = route<Ctx>(async (_req, ctx) => {
  const { slug } = await ctx.params;
  const { actor } = await requireRestaurantActor(slug);
  const tables = await query(
    `select id, label, zone, seats, qr_token, is_active from tables
      where restaurant_id = $1 order by label`,
    [actor.restaurantId],
  );
  return ok({ tables });
});

export const POST = route<Ctx>(async (req, ctx) => {
  const { slug } = await ctx.params;
  const { actor } = await requireRestaurantActor(slug);
  const body = tableSchema.parse(await readJson(req));
  const created = await createTable(actor.restaurantId, actor.staffUserId, body);
  return ok(created, { status: 201 });
});
