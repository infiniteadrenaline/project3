import { z } from 'zod';
import { ok, readJson, route } from '@/lib/api';
import { HttpError, hashPassword, verifyPassword } from '@/lib/auth';
import { requireOwner } from '@/lib/platform-auth';
import { isUniqueViolation, queryOne, withTransaction } from '@/lib/db';
import { assertAuthBudget, recordAuthFailure } from '@/lib/auth-guard';

export const runtime = 'nodejs';

const profileSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  currentPassword: z.string().min(1),
});

const passwordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128),
});

export const PATCH = route(async (req) => {
  const owner = await requireOwner();
  assertAuthBudget(req, 'owner_account_update');
  const body = profileSchema.parse(await readJson(req));
  const account = await queryOne<{ password_hash: string }>(
    'select password_hash from platform_accounts where id = $1',
    [owner.id],
  );
  if (!account || !(await verifyPassword(body.currentPassword, account.password_hash))) {
    recordAuthFailure(req, 'owner_account_update');
    throw new HttpError(422, 'Your current password is not correct.', 'bad_current_password');
  }

  try {
    await withTransaction(async (client) => {
      await client.query(
        'update platform_accounts set name = $2, email = $3 where id = $1',
        [owner.id, body.name, body.email],
      );
      // The original manager login provisioned with the owner uses the same
      // email. Keep that paired login in sync without changing separately
      // invited managers who use another address.
      await client.query(
        `update staff_users
            set name = $3, email = $4
          where role = 'manager' and lower(email) = lower($2)
            and restaurant_id in (select id from restaurants where owner_account_id = $1)`,
        [owner.id, owner.email, body.name, body.email],
      );
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new HttpError(409, 'That email is already in use by an account or a manager at one of your restaurants.', 'email_taken');
    }
    throw error;
  }

  return ok({ ok: true, owner: { name: body.name, email: body.email } });
});

export const POST = route(async (req) => {
  const owner = await requireOwner();
  assertAuthBudget(req, 'owner_password_change');
  const body = passwordSchema.parse(await readJson(req));
  const account = await queryOne<{ password_hash: string }>(
    'select password_hash from platform_accounts where id = $1',
    [owner.id],
  );
  if (!account || !(await verifyPassword(body.currentPassword, account.password_hash))) {
    recordAuthFailure(req, 'owner_password_change');
    throw new HttpError(422, 'Your current password is not correct.', 'bad_current_password');
  }
  if (body.currentPassword === body.newPassword) {
    throw new HttpError(422, 'Choose a password different from your current one.', 'same_password');
  }

  const passwordHash = await hashPassword(body.newPassword);
  await withTransaction(async (client) => {
    await client.query('update platform_accounts set password_hash = $2 where id = $1', [owner.id, passwordHash]);
    const managers = await client.query<{ id: string }>(
      `update staff_users
          set password_hash = $3
        where role = 'manager' and lower(email) = lower($2)
          and restaurant_id in (select id from restaurants where owner_account_id = $1)
        returning id`,
      [owner.id, owner.email, passwordHash],
    );
    if (managers.rows.length) {
      await client.query('delete from sessions where staff_user_id = any($1::uuid[])', [managers.rows.map((row) => row.id)]);
    }
    await client.query(
      'delete from platform_sessions where platform_account_id = $1 and id <> $2',
      [owner.id, owner.sessionId],
    );
  });

  return ok({ ok: true });
});
