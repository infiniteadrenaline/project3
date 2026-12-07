import { z } from 'zod';
import { HttpError, hashPassword, requireStaff, verifyPassword } from '@/lib/auth';
import { ok, readJson, route } from '@/lib/api';
import { query, queryOne } from '@/lib/db';
import { passwordSchema } from '@/lib/validation';
import { assertAuthBudget, recordAuthFailure } from '@/lib/auth-guard';
import { audit } from '@/lib/menu-admin';

export const runtime = 'nodejs';

const schema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.'),
  newPassword: passwordSchema,
});

/**
 * Changes the signed-in employee's own password.
 *
 * The current password is required even though the caller already holds a
 * session: a borrowed phone or an unattended till should not be enough to take
 * an account over. Every other session for the account is revoked afterwards,
 * so a password change actually ends the access it was meant to end.
 */
export const POST = route(async (req) => {
  const staff = await requireStaff();
  const body = schema.parse(await readJson(req));

  assertAuthBudget(req, 'password_change');

  const row = await queryOne<{ password_hash: string }>(
    'select password_hash from staff_users where id = $1',
    [staff.staffUserId],
  );
  if (!row || !(await verifyPassword(body.currentPassword, row.password_hash))) {
    recordAuthFailure(req, 'password_change');
    throw new HttpError(422, 'Your current password is not correct.', 'bad_current_password');
  }
  if (body.currentPassword === body.newPassword) {
    throw new HttpError(422, 'Choose a password different from your current one.', 'same_password');
  }

  await query(`update staff_users set password_hash = $2, password_changed_at = now() where id = $1`, [
    staff.staffUserId,
    await hashPassword(body.newPassword),
  ]);

  // Keep the session that made the change; drop every other one.
  await query('delete from sessions where staff_user_id = $1 and id <> $2', [
    staff.staffUserId,
    staff.sessionId,
  ]);

  await audit(
    staff.restaurantId,
    { staffUserId: staff.staffUserId, platformAccountId: null },
    'staff.password_changed',
    'staff_user',
    staff.staffUserId,
    {},
  );

  return ok({ ok: true });
});
