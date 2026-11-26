import { ensureCustomerIdentity, getCustomerSession, getGuestToken } from '@/lib/auth';
import { ok, readJson, route } from '@/lib/api';
import { restaurantFromRequest } from '@/lib/restaurant';
import { listConversationsForViewer, startConversation } from '@/lib/messaging';
import { startConversationSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Threads this browser started, so customers can pick up where they left off. */
export const GET = route(async (req) => {
  const restaurant = await restaurantFromRequest(req);
  const customer = await getCustomerSession();
  const guestToken = customer ? undefined : ((await getGuestToken()) ?? undefined);

  if (!customer && !guestToken) return ok({ conversations: [], identified: false });

  const conversations = await listConversationsForViewer({
    restaurantId: restaurant.id,
    customerId: customer?.customerId,
    guestToken,
  });
  return ok({
    conversations,
    identified: Boolean(customer),
    customer: customer ? { name: customer.name, email: customer.email } : null,
  });
});

/** Starts a conversation. Creates a guest session on the fly if none exists. */
export const POST = route(async (req) => {
  const restaurant = await restaurantFromRequest(req);
  const body = startConversationSchema.parse(await readJson(req));
  const identity = await ensureCustomerIdentity(restaurant.id);

  const created = await startConversation({
    restaurantId: restaurant.id,
    customerId: identity.customerId,
    guestToken: identity.guestToken,
    guestName: body.guestName,
    guestEmail: body.guestEmail ?? identity.email ?? undefined,
    subject: body.subject,
    firstMessage: body.body,
  });

  return ok({ conversationId: created.conversationId }, { status: 201 });
});
