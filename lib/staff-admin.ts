import { z } from 'zod';
import { query, queryOne } from '@/lib/db';
import { hashPassword } from '@/lib/auth';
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
});

export async function listStaff(restaurantId: string) {
  return query(
    `select id, email, name, role, status, created_at, last_login_at, password_changed_at
       from staff_users where restaurant_id = $1
      order by case status when 'pending' then 0 when 'active' then 1 else 2 end, name`,
    [restaurantId],
  );
}

/** A manager creating an account directly: the account is active immediately. */
export async function createStaff(restaurantId: string, auditActor: AuditActor, input: z.infer<typeof staffCreateSchema>) {
  const hash = await hashPassword(input.password);
  try {
    const rows = await query<{ id: string }>(
      `insert into staff_users (restaurant_id, email, name, password_hash, role, status)
       values ($1,$2,$3,$4,$5,'active') returning id`,
      [restaurantId, input.email, input.name, hash, input.role],
    );
    await audit(restaurantId, auditActor, 'staff.created', 'staff_user', rows[0].id, { email: input.email, role: input.role });
    await emitEvent(null, { restaurantId, channel: 'staff', kind: 'staff.created', entityId: rows[0].id });
    return { id: rows[0].id };
  } catch (error) {
    if (isUniqueViolation(error)) throw new HttpError(409, 'That email already has an account.', 'email_taken');
    throw error;
  }
}

export async function updateStaff(
  restaurantId: string,
  auditActor: AuditActor,
  staffId: string,
  input: { role?: string; status?: 'pending' | 'active' | 'disabled'; name?: string; password?: string },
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

  const passwordHash = input.password ? await hashPassword(input.password) : null;
  await query(
    `update staff_users set
        role = coalesce($3, role),
        status = coalesce($4, status),
        name = coalesce($5, name),
        password_hash = coalesce($6, password_hash),
        password_changed_at = case when $6::text is null then password_changed_at else now() end
      where restaurant_id = $1 and id = $2`,
    [restaurantId, staffId, input.role ?? null, input.status ?? null, input.name ?? null, passwordHash],
  );

  if (input.status === 'disabled') {
    await query(
      `delete from sessions where staff_user_id = $1`,
      [staffId],
    );
  }

  await audit(restaurantId, auditActor, input.status ? `staff.${input.status}` : 'staff.updated', 'staff_user', staffId, input);
  await emitEvent(null, { restaurantId, channel: 'staff', kind: 'staff.updated', entityId: staffId, payload: { status: input.status } });
  return { id: staffId };
}
