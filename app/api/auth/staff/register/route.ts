import { z } from 'zod';
import { isUniqueViolation, query, queryOne } from '@/lib/db';
import { HttpError, hashPassword } from '@/lib/auth';
import { ok, readJson, route } from '@/lib/api';
import { emailSchema, nameSchema, passwordSchema, phoneSchema, staffRoleSchema } from '@/lib/validation';
import { getCurrentRestaurant } from '@/lib/restaurant';
import { recordAuthFailure } from '@/lib/auth-guard';
import { emitEvent } from '@/lib/events';

export const runtime = 'nodejs';

const schema = z.object({
  name: nameSchema,
  email: emailSchema,
  phone: phoneSchema,
  password: passwordSchema,
  role: staffRoleSchema.default('waiter'),
});

/**
 * Staff self-registration. Accounts are created in `pending` state and cannot
 * access anything until a manager approves them.
 */
export const POST = route(async (req) => {

  const restaurant = await getCurrentRestaurant();
  const body = schema.parse(await readJson(req));

  const existing = await queryOne<{ id: string; status: string }>(
    'select id, status from staff_users where restaurant_id = $1 and lower(email) = $2',
    [restaurant.id, body.email],
  );
  if (existing) {
    recordAuthFailure(req, 'staff_register');
    throw new HttpError(409, 'An account with this email already exists. Ask a manager for access.', 'email_taken');
  }

  const hash = await hashPassword(body.password);
  let id: string;
  try {
    const rows = await query<{ id: string }>(
      `insert into staff_users (restaurant_id, email, name, password_hash, role, status)
       values ($1,$2,$3,$4,$5,'pending') returning id`,
      [restaurant.id, body.email, body.name, hash, body.role],
    );
    id = rows[0].id;
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new HttpError(409, 'An account with this email already exists.', 'email_taken');
    }
    throw error;
  }

  await emitEvent(null, {
    restaurantId: restaurant.id,
    channel: 'staff',
    kind: 'staff.requested',
    entityId: id,
    payload: { name: body.name, role: body.role },
  });

  return ok({ status: 'pending', message: 'Request received. A manager will approve your account shortly.' }, { status: 201 });
});
