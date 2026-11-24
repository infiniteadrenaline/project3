import { requireStaff } from '@/lib/auth';
import { ok, readJson, route } from '@/lib/api';
import { getConversation, listConversations, listMessages } from '@/lib/messaging';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Full conversation list for the inbox. Kitchen has no access to guest messaging. */
export const GET = route(async () => {
  const staff = await requireStaff(['waiter', 'manager']);
  const conversations = await listConversations(staff.restaurantId, 100);
  const unread = conversations.filter((c) => c.unread_for_staff).length;
  return ok({ conversations, unread });
});

export const POST = route(async (req) => {
  const staff = await requireStaff(['waiter', 'manager']);
  const body = (await readJson<{ conversationId?: string }>(req)) ?? {};
  if (!body.conversationId) return ok({ messages: [] });
  const conversation = await getConversation(staff.restaurantId, body.conversationId);
  if (!conversation) return ok({ messages: [] });
  const messages = await listMessages(conversation.id);
  return ok({ conversation, messages });
});
