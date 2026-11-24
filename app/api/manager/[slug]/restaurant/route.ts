import { ok, readJson, route } from '@/lib/api';
import { settingsSchema, updateSettings } from '@/lib/settings-admin';
import { requireRestaurantActor } from '@/lib/restaurant-access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ slug: string }> };

export const GET = route<Ctx>(async (_req, ctx) => {
  const { slug } = await ctx.params;
  const { restaurant } = await requireRestaurantActor(slug);
  return ok({ restaurant });
});

export const PATCH = route<Ctx>(async (req, ctx) => {
  const { slug } = await ctx.params;
  const { actor } = await requireRestaurantActor(slug);
  const body = settingsSchema.parse(await readJson(req));
  await updateSettings(actor.restaurantId, actor.staffUserId, body);
  return ok({ ok: true });
});
