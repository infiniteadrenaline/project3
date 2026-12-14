import { z } from 'zod';
import { ok, route } from '@/lib/api';
import { HttpError } from '@/lib/auth';
import { requireOwner } from '@/lib/platform-auth';
import { queryOne, withTransaction } from '@/lib/db';

export const runtime = 'nodejs';

type Ctx = { params: Promise<{ id: string }> };

export const DELETE = route<Ctx>(async (_req, ctx) => {
  const owner = await requireOwner();
  const { id } = await ctx.params;
  const restaurantId = z.string().uuid().parse(id);

  await withTransaction(async (client) => {
    const result = await client.query(
      `update restaurants
          set archived_at = now(), updated_at = now()
        where id = $1 and owner_account_id = $2 and archived_at is null
        returning id`,
      [restaurantId, owner.id],
    );
    if (!result.rows[0]) throw new HttpError(404, 'Restaurant not found.', 'not_found');

    // End active staff/customer sessions scoped to this restaurant. Operational
    // records and the restaurant's data remain intact for a possible restore.
    await client.query('delete from sessions where restaurant_id = $1', [restaurantId]);
  });

  return ok({ ok: true, archived: true });
});

export const PATCH = route<Ctx>(async (_req, ctx) => {
  const owner = await requireOwner();
  const { id } = await ctx.params;
  const restaurantId = z.string().uuid().parse(id);
  const row = await queryOne<{ id: string }>(
    `update restaurants
        set archived_at = null, updated_at = now()
      where id = $1 and owner_account_id = $2 and archived_at is not null
      returning id`,
    [restaurantId, owner.id],
  );
  if (!row) throw new HttpError(404, 'Archived restaurant not found.', 'not_found');
  return ok({ ok: true, archived: false });
});
