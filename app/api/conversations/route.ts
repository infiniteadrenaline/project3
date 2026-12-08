import { requireCustomer } from '@/lib/auth';
import { ok, readJson, route } from '@/lib/api';
import { restaurantFromRequest } from '@/lib/restaurant';
import { customerProfileFor } from '@/lib/customer-accounts';
import { listConversationsForViewer, startConversation } from '@/lib/messaging';
import { startConversationSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The signed-in customer's threads at this restaurant. */
export const GET = route(async (req) => {
  const restaurant = await restaurantFromRequest(req);
  const customer = await requireCustomer();
  const profile = await customerProfileFor({ restaurantId: restaurant.id, account: customer });

  const conversations = await listConversationsForViewer({
    restaurantId: restaurant.id,
    customerId: profile.id,
  });
  return ok({
    conversations,
    customer: { name: customer.name, email: customer.email },
  });
});

export const POST = route(async (req) => {
  const restaurant = await restaurantFromRequest(req);
  const body = startConversationSchema.parse(await readJson(req));
  const customer = await requireCustomer();
  const profile = await customerProfileFor({ restaurantId: restaurant.id, account: customer });

  const created = await startConversation({
    restaurantId: restaurant.id,
    customerId: profile.id,
    // The account is the source of truth for contact details, so a thread can
    // never present the floor with a name that is not the signed-in person's.
    guestName: customer.name || body.guestName || customer.email,
    guestEmail: customer.email,
    subject: body.subject,
    firstMessage: body.body,
  });

  return ok({ conversationId: created.conversationId }, { status: 201 });
});
