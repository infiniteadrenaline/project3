import { z } from 'zod';
import { query, queryOne, withTransaction } from '@/lib/db';
import { changeStaffPassword, getStaffSession, hashPassword, hashPin, verifyPin } from '@/lib/auth';
import { isUniqueViolation } from '@/lib/db';
import { HttpError } from '@/lib/auth';
import { staffRoleSchema } from '@/lib/validation';
import { audit, type AuditActor } from '@/lib/menu-admin';
import { emailSchema, nameSchema, passwordSchema } from '@/lib/validation';
import { emitEvent } from '@/lib/events';

export const staffCreateSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  password: passwordSchema,
  role: staffRoleSchema,
  /** Optional 4-6 digit shift PIN for signing in on a shared device. */
  pin: z.string().regex(/^\d{4,6}$/, 'Use 4 to 6 digits.').optional(),
});

export async function listStaff(restaurantId: string) {
  return query(
    `select id, email, name, role, status, created_at, last_login_at, password_changed_at,
            (pin_hash is not null) as has_pin
       from staff_users where restaurant_id = $1
      order by case status when 'pending' then 0 when 'active' then 1 else 2 end, name`,
    [restaurantId],
  );
}

/**
 * True when another active account in the restaurant already uses this PIN.
 *
 * PINs are short, so collisions are likely by chance, and two people sharing a
 * code would defeat the attribution a shared-device sign-in exists to provide.
 * Checked in the application because the hash is salted and cannot be compared
 * in SQL.
 */
async function pinTaken(restaurantId: string, pin: string, exceptStaffId?: string): Promise<boolean> {
  const rows = await query<{ id: string; pin_hash: string }>(
    `select id, pin_hash from staff_users
      where restaurant_id = $1 and pin_hash is not null and id <> $2`,
    [restaurantId, exceptStaffId ?? '00000000-0000-0000-0000-000000000000'],
  );
  for (const row of rows) {
    if (await verifyPin(pin, row.pin_hash)) return true;
  }
  return false;
}

/** A manager creating an account directly: the account is active immediately. */
export async function createStaff(restaurantId: string, auditActor: AuditActor, input: z.infer<typeof staffCreateSchema>) {
  const hash = await hashPassword(input.password);
  if (input.pin && (await pinTaken(restaurantId, input.pin))) {
    throw new HttpError(409, 'Another team member already uses that PIN. Choose a different one.', 'pin_taken');
  }
  const pinHash = input.pin ? await hashPin(input.pin) : null;
  try {
    const rows = await query<{ id: string }>(
      `insert into staff_users (restaurant_id, email, name, password_hash, role, status, pin_hash, pin_set_at)
       values ($1,$2,$3,$4,$5,'active',$6, case when $6::text is null then null else now() end)
       returning id`,
      [restaurantId, input.email, input.name, hash, input.role, pinHash],
    );
    await audit(restaurantId, auditActor, 'staff.created', 'staff_user', rows[0].id, {
      email: input.email,
      role: input.role,
      pin: Boolean(input.pin),
    });
    await emitEvent(null, { restaurantId, channel: 'staff', kind: 'staff.created', entityId: rows[0].id });
    return { id: rows[0].id };
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new HttpError(409, 'That email already has an account.', 'email_taken');
    }
    throw error;
  }
}

/**
 * Removes an account so its email can be reused, without losing history.
 *
 * A hard delete is the only thing that frees `(restaurant_id, email)` — the
 * unique key that makes an address un-reinvitable — so "disable" cannot stand in
 * for it. What a delete leaves behind is deliberate:
 *
 * - `sessions` cascade, which is what ends access immediately.
 * - `messages`, `orders`, `reservations` and `conversations` keep their rows with
 *   the staff column nulled (`on delete set null`). A guest thread still shows
 *   who said what, because `messages.sender_name` is stored per message rather
 *   than joined. Service history stays attributable in prose even though it can
 *   no longer be filtered by person.
 * - The `audit_log` row recording the deletion keeps its action, entity and
 *   timestamp; only the actor reference is nulled, exactly like every other
 *   entry that account ever wrote.
 *
 * The two guards mirror `updateStaff`: nobody deletes themselves, and the last
 * active manager cannot be removed, or the restaurant loses all management.
 */
export async function deleteStaff(restaurantId: string, auditActor: AuditActor, staffId: string) {
  const target = await queryOne<{ id: string; role: string; status: string; email: string }>(
    'select id, role, status, email from staff_users where restaurant_id = $1 and id = $2',
    [restaurantId, staffId],
  );
  if (!target) throw new HttpError(404, 'Team member not found.', 'not_found');

  if (staffId === auditActor.staffUserId) {
    throw new HttpError(422, 'You cannot delete your own account.', 'self_delete');
  }

  if (target.role === 'manager' && target.status === 'active') {
    const managers = await query<{ count: string }>(
      `select count(*)::text as count from staff_users
        where restaurant_id = $1 and role = 'manager' and status = 'active' and id <> $2`,
      [restaurantId, staffId],
    );
    if (Number(managers[0]?.count ?? 0) === 0) {
      throw new HttpError(422, 'At least one active manager must remain.', 'last_manager');
    }
  }

  // Audit first: once the row is gone there is nothing left to describe.
  await audit(restaurantId, auditActor, 'staff.deleted', 'staff_user', staffId, {
    email: target.email,
    role: target.role,
    status: target.status,
  });

  await query('delete from staff_users where restaurant_id = $1 and id = $2', [restaurantId, staffId]);
  await emitEvent(null, { restaurantId, channel: 'staff', kind: 'staff.deleted', entityId: staffId });
  return { id: staffId };
}

export async function updateStaff(
  restaurantId: string,
  auditActor: AuditActor,
  staffId: string,
  input: {
    role?: string;
    status?: 'pending' | 'active' | 'disabled';
    name?: string;
    password?: string;
    /** A new PIN, or null to remove the one on file. Omit to leave it alone. */
    pin?: string | null;
  },
) {
  const target = await queryOne<{ id: string; role: string; status: string; email: string }>(
    'select id, role, status, email from staff_users where restaurant_id = $1 and id = $2',
    [restaurantId, staffId],
  );
  if (!target) throw new HttpError(404, 'Team member not found.', 'not_found');

  // Never let a manager strip their own access, or lock the restaurant out of management.
  if (staffId === auditActor.staffUserId && (input.role && input.role !== 'manager')) {
    throw new HttpError(422, 'You cannot change your own role. Ask another manager.', 'self_demotion');
  }
  if (staffId === auditActor.staffUserId && input.status && input.status !== 'active') {
    throw new HttpError(422, 'You cannot disable your own account.', 'self_disable');
  }
  if (target.role === 'manager' && (input.role && input.role !== 'manager' || input.status === 'disabled')) {
    const managers = await query<{ count: string }>(
      `select count(*)::text as count from staff_users
        where restaurant_id = $1 and role = 'manager' and status = 'active' and id <> $2`,
      [restaurantId, staffId],
    );
    if (Number(managers[0]?.count ?? 0) === 0) {
      throw new HttpError(422, 'At least one active manager must remain.', 'last_manager');
    }
  }

  if (input.pin && (await pinTaken(restaurantId, input.pin, staffId))) {
    throw new HttpError(409, 'Another team member already uses that PIN. Choose a different one.', 'pin_taken');
  }
  // `undefined` means "leave the PIN alone"; `null` means "remove it".
  const pinProvided = input.pin !== undefined;
  const pinHash = input.pin ? await hashPin(input.pin) : null;

  const passwordHash = input.password ? await hashPassword(input.password) : null;
  // Resetting your *own* password keeps the session you are using; resetting a
  // teammate's keeps nothing, because your cookie is not theirs. Resolved before
  // the transaction so the lookup does not borrow a second pool connection.
  const keepSessionId =
    passwordHash && staffId === auditActor.staffUserId
      ? (await getStaffSession())?.sessionId
      : undefined;

  // One transaction: a profile edit and a password reset commit together, so a
  // failure cannot leave the new hash in place with the old sessions alive.
  await withTransaction(async (client) => {
    await client.query(
      `update staff_users set
          role = coalesce($3, role),
          status = coalesce($4, status),
          name = coalesce($5, name),
          pin_hash = case when $6::boolean then $7::text else pin_hash end,
          pin_set_at = case when $6::boolean then case when $7::text is null then null else now() end
                            else pin_set_at end
        where restaurant_id = $1 and id = $2`,
      [restaurantId, staffId, input.role ?? null, input.status ?? null, input.name ?? null, pinProvided, pinHash],
    );

    if (input.status === 'disabled') {
      await client.query('delete from sessions where staff_user_id = $1', [staffId]);
    }

    if (passwordHash) {
      // A manager reset ends the target's sessions exactly as a self-service
      // change would. Without this, a password reset was the one way to "fix"
      // an account while leaving whoever knew the old password still signed in.
      await changeStaffPassword({
        staffUserId: staffId,
        passwordHash,
        keepSessionId,
        client,
      });
    }
  });

  await audit(restaurantId, auditActor, input.status ? `staff.${input.status}` : 'staff.updated', 'staff_user', staffId, input);
  await emitEvent(null, { restaurantId, channel: 'staff', kind: 'staff.updated', entityId: staffId, payload: { status: input.status } });
  return { id: staffId };
}
