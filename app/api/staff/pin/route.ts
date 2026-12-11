import { z } from 'zod';
import { HttpError, hashPin, requireStaff, verifyPassword, verifyPin } from '@/lib/auth';
import { ok, readJson, route } from '@/lib/api';
import { query, queryOne } from '@/lib/db';
import { assertAuthBudget, recordAuthFailure } from '@/lib/auth-guard';
import { audit } from '@/lib/menu-admin';

export const runtime = 'nodejs';

const schema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.'),
  /** A 4-6 digit PIN, or null to remove the one on file. */
  pin: z.union([z.string().regex(/^\d{4,6}$/, 'Use 4 to 6 digits.'), z.null()]),
});

/**
 * Sets or clears the signed-in employee's shift PIN.
 *
 * The password is required even though a session already exists: a PIN is a
 * fast way in on a shared device, so the person who can create one must be the
 * person who owns the account, not whoever is standing at the till.
 */
export const POST = route(async (req) => {
  const staff = await requireStaff();
  const body = schema.parse(await readJson(req));

  assertAuthBudget(req, 'pin_change');

  const row = await queryOne<{ password_hash: string }>(
    'select password_hash from staff_users where id = $1',
    [staff.staffUserId],
  );
  if (!row || !(await verifyPassword(body.currentPassword, row.password_hash))) {
    recordAuthFailure(req, 'pin_change');
    throw new HttpError(422, 'Your current password is not correct.', 'bad_current_password');
  }

  if (body.pin) {
    // Two people sharing a PIN would defeat the attribution it exists to give.
    const others = await query<{ pin_hash: string }>(
      `select pin_hash from staff_users
        where restaurant_id = $1 and pin_hash is not null and id <> $2`,
      [staff.restaurantId, staff.staffUserId],
    );
    for (const other of others) {
      if (await verifyPin(body.pin, other.pin_hash)) {
        throw new HttpError(409, 'A teammate already uses that PIN. Choose a different one.', 'pin_taken');
      }
    }
  }

  await query(
    `update staff_users
        set pin_hash = $2, pin_set_at = case when $2::text is null then null else now() end
      where id = $1`,
    [staff.staffUserId, body.pin ? await hashPin(body.pin) : null],
  );

  await audit(
    staff.restaurantId,
    { staffUserId: staff.staffUserId, platformAccountId: null },
    body.pin ? 'staff.pin_set' : 'staff.pin_cleared',
    'staff_user',
    staff.staffUserId,
    {},
  );

  return ok({ ok: true, hasPin: Boolean(body.pin) });
});
