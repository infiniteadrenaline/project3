import { z } from 'zod';
import { requireStaff } from '@/lib/auth';
import { ok, readJson, route } from '@/lib/api';
import {
  claimConversation,
  getConversation,
  listMessages,
  markConversationRead,
  postStaffMessage,
  releaseConversation,
  setConversationStatus,
} from '@/lib/messaging';
import { HttpError } from '@/lib/auth';
import { query } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (req, ctx) => {
  const staff = await requireStaff(['waiter', 'manager']);
  const { id } = await ctx.params;
  const conversation = await getConversation(staff.restaurantId, id);
  if (!conversation) throw new HttpError(404, 'Conversation not found.', 'not_found');
  const messages = await listMessages(id);

  // Staff should see the guest's history without leaving the thread.
  const email = conversation.guest_email;
  const [reservations, orders] = email
    ? await Promise.all([
        query(
          `select id, reservation_date, reservation_time, party_size, status from reservations
            where restaurant_id = $1 and lower(guest_email) = lower($2)
            order by reservation_date desc limit 5`,
          [staff.restaurantId, email],
        ),
        query(
          `select id, '#' || order_number::text as reference, status, subtotal_cents, created_at from orders
            where restaurant_id = $1 and lower(guest_email) = lower($2)
            order by created_at desc limit 5`,
          [staff.restaurantId, email],
        ),
      ])
    : [[], []];

  return ok({ conversation, messages, context: { reservations, orders } });
});

const replySchema = z.object({ body: z.string().trim().min(1, 'Write a message first.').max(4000) });

/** Waiter replies. Kitchen accounts cannot message customers. */
export const POST = route<Ctx>(async (req, ctx) => {
  const staff = await requireStaff(['waiter', 'manager']);
  const { id } = await ctx.params;
  const conversation = await getConversation(staff.restaurantId, id);
  if (!conversation) throw new HttpError(404, 'Conversation not found.', 'not_found');

  const body = replySchema.parse(await readJson(req));
  const message = await postStaffMessage({
    restaurantId: staff.restaurantId,
    conversationId: id,
    staffUserId: staff.staffUserId,
    staffName: staff.name,
    role: staff.role,
    body: body.body,
  });
  return ok({ message }, { status: 201 });
});

const patchSchema = z.object({
  read: z.boolean().optional(),
  status: z.enum(['open', 'closed']).optional(),
  ownership: z.enum(['claim', 'release']).optional(),
});

export const PATCH = route<Ctx>(async (req, ctx) => {
  const staff = await requireStaff(['waiter', 'manager']);
  const { id } = await ctx.params;
  const conversation = await getConversation(staff.restaurantId, id);
  if (!conversation) throw new HttpError(404, 'Conversation not found.', 'not_found');

  const body = patchSchema.parse(await readJson(req));
  if (body.read) await markConversationRead(staff.restaurantId, id);
  if (body.status) await setConversationStatus(staff.restaurantId, id, body.status);

  let updated = conversation;
  if (body.ownership === 'claim') {
    updated = await claimConversation({
      restaurantId: staff.restaurantId,
      conversationId: id,
      staffUserId: staff.staffUserId,
      role: staff.role,
    });
  } else if (body.ownership === 'release') {
    updated = await releaseConversation({
      restaurantId: staff.restaurantId,
      conversationId: id,
      staffUserId: staff.staffUserId,
      role: staff.role,
    });
  }

  return ok({ ok: true, conversation: updated });
});

/** Customer context shown beside the thread: reservations and orders by email. */
export const DELETE = route<Ctx>(async (_req, ctx) => {
  const staff = await requireStaff(['manager']);
  const { id } = await ctx.params;
  const conversation = await getConversation(staff.restaurantId, id);
  if (!conversation) throw new HttpError(404, 'Conversation not found.', 'not_found');
  await query('delete from conversations where restaurant_id = $1 and id = $2', [staff.restaurantId, id]);
  return ok({ ok: true });
});
