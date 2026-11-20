import { z } from 'zod';
import { requireStaff } from '@/lib/auth';
import { ok, readJson, route } from '@/lib/api';
import { updateStaff } from '@/lib/staff-admin';
import { staffRoleSchema } from '@/lib/validation';
import { passwordSchema } from '@/lib/validation';

export const runtime = 'nodejs';

type Ctx = { params: Promise<{ id: string }> };

const schema = z.object({
  role: staffRoleSchema.optional(),
  status: z.enum(['pending', 'active', 'disabled']).optional(),
  name: z.string().trim().min(1).max(120).optional(),
  password: passwordSchema.optional(),
});

export const PATCH = route<Ctx>(async (req, ctx) => {
  const staff = await requireStaff(['manager']);
  const { id } = await ctx.params;
  const body = schema.parse(await readJson(req));
  await updateStaff(staff.restaurantId, staff.staffUserId, id, body);
  return ok({ ok: true });
});
