import { z } from 'zod';
import { getCustomerSession, getGuestToken, HttpError } from '@/lib/auth';
import { ok, readJson, route, rateLimit, clientIp } from '@/lib/api';
import { restaurantFromRequest } from '@/lib/restaurant';
import { conversationOwnedByViewer, listMessages, postCustomerMessage } from '@/lib/messaging';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

async function viewer() {
  const customer = await getCustomerSession();
  const guestToken = customer ? undefined : ((await getGuestToken()) ?? undefined);
  if (!customer && !guestToken) {
    throw new HttpError(401, 'Start a conversation first.', 'unauthenticated');
  }
  return { customerId: customer?.customerId, guestToken, name: customer?.name };
}

export const GET = route<Ctx>(async (req, ctx) => {
  const { id } = await ctx.params;
  const restaurant = await restaurantFromRequest(req);
  const identity = await viewer();
  await conversationOwnedByViewer({ restaurantId: restaurant.id, conversationId: id, ...identity });
  const messages = await listMessages(id);
  return ok({ messages });
});

const schema = z.object({ body: z.string().trim().min(1, 'Write a message first.').max(4000) });

export const POST = route<Ctx>(async (req, ctx) => {
  rateLimit(`message:customer:${clientIp(req)}`, 240, 60_000);
  const { id } = await ctx.params;
  const restaurant = await restaurantFromRequest(req);
  const identity = await viewer();
  const conversation = await conversationOwnedByViewer({
    restaurantId: restaurant.id,
    conversationId: id,
    ...identity,
  });
  if (conversation.status === 'closed') {
    throw new HttpError(409, 'This conversation was closed. Start a new one and we will pick it up.', 'conversation_closed');
  }

  const body = schema.parse(await readJson(req));
  const message = await postCustomerMessage({
    restaurantId: restaurant.id,
    conversationId: id,
    senderName: identity.name ?? conversation.guest_name ?? 'Guest',
    body: body.body,
  });
  return ok({ message }, { status: 201 });
});
