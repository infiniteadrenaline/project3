import { requireStaff } from '@/lib/auth';
import { ok, readJson, route } from '@/lib/api';
import { deleteMenuItem, itemSchema, saveMenuItem, setItemAvailability } from '@/lib/menu-admin';
import { z } from 'zod';

export const runtime = 'nodejs';

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>(async (req, ctx) => {
  const staff = await requireStaff(['manager']);
  const { id } = await ctx.params;
  const raw = await readJson<Record<string, unknown>>(req);

  // Quick availability toggle from the menu screen.
  if (Object.keys(raw).length === 1 && 'isAvailable' in raw) {
    const { isAvailable } = z.object({ isAvailable: z.boolean() }).parse(raw);
    return ok(await setItemAvailability(staff.restaurantId, staff.staffUserId, id, isAvailable));
  }

  const body = itemSchema.parse(raw);
  const saved = await saveMenuItem(staff.restaurantId, staff.staffUserId, body, id);
  return ok(saved);
});

export const DELETE = route<Ctx>(async (_req, ctx) => {
  const staff = await requireStaff(['manager']);
  const { id } = await ctx.params;
  await deleteMenuItem(staff.restaurantId, staff.staffUserId, id);
  return ok({ ok: true });
});
