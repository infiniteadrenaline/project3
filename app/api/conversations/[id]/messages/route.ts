import { z } from 'zod';
import { requireCustomer } from '@/lib/auth';
import { ok, readJson, route, rateLimit, clientIp } from '@/lib/api';
import { restaurantFromRequest } from '@/lib/restaurant';
import { customerProfileFor } from '@/lib/customer-accounts';
import { conversationOwnedByViewer, listMessages, postCustomerMessage } from '@/lib/messaging';
import { HttpError } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

/** Resolves the caller's profile at this restaurant and proves thread ownership. */
async function ownedThread(req: Request, conversationId: string) {
  const restaurant = await restaurantFromRequest(req);
  const customer = await requireCustomer();
  const profile = await customerProfileFor({ restaurantId: restaurant.id, account: customer });
  const conversation = await conversationOwnedByViewer({
    restaurantId: restaurant.id,
    conversationId,
    customerId: profile.id,
  });
  return { restaurant, customer, conversation };
}

export const GET = route<Ctx>(async (req, ctx) => {
  const { id } = await ctx.params;
  await ownedThread(req, id);
  const messages = await listMessages(id);
  return ok({ messages });
});

const schema = z.object({ body: z.string().trim().min(1, 'Write a message first.').max(4000) });

export const POST = route<Ctx>(async (req, ctx) => {
  rateLimit(`message:customer:${clientIp(req)}`, 240, 60_000);
  const { id } = await ctx.params;
  const { restaurant, customer, conversation } = await ownedThread(req, id);
  if (conversation.status === 'closed') {
    throw new HttpError(409, 'This conversation was closed. Start a new one and we will pick it up.', 'conversation_closed');
  }

  const body = schema.parse(await readJson(req));
  const message = await postCustomerMessage({
    restaurantId: restaurant.id,
    conversationId: id,
    senderName: customer.name,
    body: body.body,
  });
  return ok({ message }, { status: 201 });
});
