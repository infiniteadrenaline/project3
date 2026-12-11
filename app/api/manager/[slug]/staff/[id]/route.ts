import { z } from 'zod';
import { ok, readJson, route } from '@/lib/api';
import { deleteStaff, updateStaff } from '@/lib/staff-admin';
import { passwordSchema, staffRoleSchema } from '@/lib/validation';
import { requireRestaurantActor } from '@/lib/restaurant-access';

export const runtime = 'nodejs';

type Ctx = { params: Promise<{ slug: string; id: string }> };

const schema = z.object({
  role: staffRoleSchema.optional(),
  status: z.enum(['pending', 'active', 'disabled']).optional(),
  name: z.string().trim().min(1).max(120).optional(),
  password: passwordSchema.optional(),
  /** `null` clears the PIN; a 4-6 digit string sets it; omitted leaves it. */
  pin: z.union([z.string().regex(/^\d{4,6}$/, 'Use 4 to 6 digits.'), z.null()]).optional(),
});

export const PATCH = route<Ctx>(async (req, ctx) => {
  const { slug, id } = await ctx.params;
  const { actor } = await requireRestaurantActor(slug);
  const body = schema.parse(await readJson(req));
  await updateStaff(actor.restaurantId, actor, id, body);
  return ok({ ok: true });
});

/** Deletes the account outright so the email can be reused. History is kept. */
export const DELETE = route<Ctx>(async (_req, ctx) => {
  const { slug, id } = await ctx.params;
  const { actor } = await requireRestaurantActor(slug);
  await deleteStaff(actor.restaurantId, actor, id);
  return ok({ ok: true });
});
