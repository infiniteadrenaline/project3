import { query, queryOne, withTransaction } from './db';
import { HttpError, type StaffRole } from './auth';
import { emitEvent } from './events';

export type ConversationRow = {
  id: string;
  guest_name: string | null;
  guest_email: string | null;
  subject: string | null;
  status: 'open' | 'closed';
  unread_for_staff: boolean;
  assigned_staff_id: string | null;
  assigned_staff_name: string | null;
  last_message_at: string;
  last_message_preview: string | null;
  created_at: string;
  message_count: number;
};

/** Columns every conversation read shares, including who owns the thread. */
const CONVERSATION_COLUMNS = `c.id, c.guest_name, c.guest_email, c.subject, c.status, c.unread_for_staff,
            c.assigned_staff_id, su.name as assigned_staff_name,
            c.last_message_at, c.last_message_preview, c.created_at,
            (select count(*)::int from messages m where m.conversation_id = c.id) as message_count`;

export type MessageRow = {
  id: string;
  conversation_id: string;
  sender_type: 'customer' | 'staff' | 'system';
  sender_name: string;
  body: string;
  created_at: string;
};

export async function listConversations(
  restaurantId: string,
  limit = 100,
  options: { awaitingStaffOnly?: boolean } = {},
): Promise<ConversationRow[]> {
  return query<ConversationRow>(
    `select ${CONVERSATION_COLUMNS}
       from conversations c
       left join staff_users su on su.id = c.assigned_staff_id
      where c.restaurant_id = $1
        and ($3::boolean is not true or (c.unread_for_staff and c.status = 'open'))
      order by c.unread_for_staff desc, c.last_message_at desc
      limit $2`,
    [restaurantId, limit, options.awaitingStaffOnly ?? false],
  );
}

export async function getConversation(restaurantId: string, id: string): Promise<ConversationRow | null> {
  return queryOne<ConversationRow>(
    `select ${CONVERSATION_COLUMNS}
       from conversations c
       left join staff_users su on su.id = c.assigned_staff_id
      where c.restaurant_id = $1 and c.id = $2`,
    [restaurantId, id],
  );
}

/** Conversations visible to a specific customer or guest session. */
export async function listConversationsForViewer(params: {
  restaurantId: string;
  customerId: string;
  limit?: number;
}): Promise<ConversationRow[]> {
  return query<ConversationRow>(
    `select ${CONVERSATION_COLUMNS}
       from conversations c
       left join staff_users su on su.id = c.assigned_staff_id
      where c.restaurant_id = $1 and c.customer_id = $2
      order by c.last_message_at desc
      limit $3`,
    [params.restaurantId, params.customerId, params.limit ?? 20],
  );
}

export async function listMessages(conversationId: string, limit = 300): Promise<MessageRow[]> {
  return query<MessageRow>(
    `select id, conversation_id, sender_type, sender_name, body, created_at
       from messages where conversation_id = $1 order by created_at asc, id asc limit $2`,
    [conversationId, limit],
  );
}

export async function startConversation(params: {
  restaurantId: string;
  customerId: string;
  guestName: string;
  guestEmail?: string;
  subject?: string;
  firstMessage: string;
}): Promise<{ conversationId: string; messageId: string }> {
  return withTransaction(async (client) => {
    const created = await client.query<{ id: string }>(
      `insert into conversations (restaurant_id, customer_id, guest_name, guest_email,
                                  subject, unread_for_staff, last_message_preview)
       values ($1,$2,$3,$4,$5,true,$6) returning id`,
      [
        params.restaurantId,
        params.customerId,
        params.guestName,
        params.guestEmail ?? null,
        params.subject ?? null,
        params.firstMessage.slice(0, 140),
      ],
    );
    const conversationId = created.rows[0].id;
    const message = await client.query<{ id: string }>(
      `insert into messages (restaurant_id, conversation_id, sender_type, sender_name, body)
       values ($1,$2,'customer',$3,$4) returning id`,
      [params.restaurantId, conversationId, params.guestName, params.firstMessage],
    );
    await emitEvent(client, {
      restaurantId: params.restaurantId,
      channel: 'messages',
      kind: 'conversation.created',
      entityId: conversationId,
      payload: { preview: params.firstMessage.slice(0, 140) },
    });
    return { conversationId, messageId: message.rows[0].id };
  });
}

/**
 * Ensures the viewer may read this conversation.
 *
 * The lookup is scoped to the caller's profile in the same query rather than
 * fetched and compared afterwards, so a thread belonging to someone else is
 * indistinguishable from one that does not exist.
 */
export async function conversationOwnedByViewer(params: {
  restaurantId: string;
  conversationId: string;
  customerId: string;
}): Promise<ConversationRow> {
  const conversation = await queryOne<ConversationRow>(
    `select ${CONVERSATION_COLUMNS}
       from conversations c
       left join staff_users su on su.id = c.assigned_staff_id
      where c.restaurant_id = $1 and c.id = $2 and c.customer_id = $3`,
    [params.restaurantId, params.conversationId, params.customerId],
  );
  if (!conversation) throw new HttpError(404, 'Conversation not found.', 'not_found');
  return conversation;
}

export async function postCustomerMessage(params: {
  restaurantId: string;
  conversationId: string;
  senderName: string;
  body: string;
}): Promise<MessageRow> {
  return withTransaction(async (client) => {
    const message = await client.query<MessageRow>(
      `insert into messages (restaurant_id, conversation_id, sender_type, sender_name, body)
       values ($1,$2,'customer',$3,$4)
       returning id, conversation_id, sender_type, sender_name, body, created_at`,
      [params.restaurantId, params.conversationId, params.senderName, params.body],
    );
    await client.query(
      `update conversations set last_message_at = now(), last_message_preview = $2, unread_for_staff = true,
              status = 'open'
        where id = $1`,
      [params.conversationId, params.body.slice(0, 140)],
    );
    await emitEvent(client, {
      restaurantId: params.restaurantId,
      channel: 'messages',
      kind: 'message.created',
      entityId: params.conversationId,
      payload: { sender: 'customer', preview: params.body.slice(0, 140) },
    });
    return message.rows[0];
  });
}

export async function postStaffMessage(params: {
  restaurantId: string;
  conversationId: string;
  staffUserId: string;
  staffName: string;
  role: StaffRole;
  body: string;
}): Promise<MessageRow> {
  return withTransaction(async (client) => {
    // Answering a guest claims them, so two waiters do not reply over each
    // other. The owner (or a manager) keeps the thread; anyone else is refused.
    const claimed = await client.query<{ id: string }>(
      `update conversations
          set assigned_staff_id = $3, assigned_at = coalesce(assigned_at, now())
        where restaurant_id = $1 and id = $2
          and (assigned_staff_id is null or assigned_staff_id = $3 or $4::boolean)
        returning id`,
      [params.restaurantId, params.conversationId, params.staffUserId, params.role === 'manager'],
    );
    if (!claimed.rows.length) {
      const existing = await client.query('select id from conversations where restaurant_id = $1 and id = $2', [
        params.restaurantId,
        params.conversationId,
      ]);
      if (!existing.rows.length) throw new HttpError(404, 'Conversation not found.', 'not_found');
      throw new HttpError(409, 'Another teammate is already answering this guest.', 'already_claimed');
    }

    const message = await client.query<MessageRow>(
      `insert into messages (restaurant_id, conversation_id, sender_type, sender_name, staff_user_id, body)
       values ($1,$2,'staff',$3,$4,$5)
       returning id, conversation_id, sender_type, sender_name, body, created_at`,
      [params.restaurantId, params.conversationId, params.staffName, params.staffUserId, params.body],
    );
    await client.query(
      `update conversations set last_message_at = now(), last_message_preview = $2, unread_for_staff = false
        where id = $1`,
      [params.conversationId, params.body.slice(0, 140)],
    );
    await emitEvent(client, {
      restaurantId: params.restaurantId,
      channel: 'messages',
      kind: 'message.created',
      entityId: params.conversationId,
      payload: { sender: 'staff', preview: params.body.slice(0, 140) },
    });
    return message.rows[0];
  });
}

/**
 * Take ownership of a thread. Claiming is first-come: if someone else already
 * holds it, the claim fails rather than silently reassigning the guest.
 * Managers may take over an existing claim.
 */
export async function claimConversation(params: {
  restaurantId: string;
  conversationId: string;
  staffUserId: string;
  role: StaffRole;
}): Promise<ConversationRow> {
  const updated = await query<{ id: string }>(
    `update conversations
        set assigned_staff_id = $3, assigned_at = now()
      where restaurant_id = $1 and id = $2
        and (assigned_staff_id is null or assigned_staff_id = $3 or $4::boolean)
      returning id`,
    [params.restaurantId, params.conversationId, params.staffUserId, params.role === 'manager'],
  );
  if (!updated.length) {
    const existing = await getConversation(params.restaurantId, params.conversationId);
    if (!existing) throw new HttpError(404, 'Conversation not found.', 'not_found');
    throw new HttpError(409, 'Another teammate is already answering this guest.', 'already_claimed');
  }
  const conversation = await getConversation(params.restaurantId, params.conversationId);
  if (!conversation) throw new HttpError(404, 'Conversation not found.', 'not_found');
  await emitEvent(null, {
    restaurantId: params.restaurantId,
    channel: 'messages',
    kind: 'conversation.claimed',
    entityId: params.conversationId,
    payload: { staffUserId: params.staffUserId },
  });
  return conversation;
}

/** Give a thread back to the floor. Only the owner or a manager may release it. */
export async function releaseConversation(params: {
  restaurantId: string;
  conversationId: string;
  staffUserId: string;
  role: StaffRole;
}): Promise<ConversationRow> {
  const updated = await query<{ id: string }>(
    `update conversations
        set assigned_staff_id = null, assigned_at = null
      where restaurant_id = $1 and id = $2
        and (assigned_staff_id = $3 or $4::boolean)
      returning id`,
    [params.restaurantId, params.conversationId, params.staffUserId, params.role === 'manager'],
  );
  if (!updated.length) {
    const existing = await getConversation(params.restaurantId, params.conversationId);
    if (!existing) throw new HttpError(404, 'Conversation not found.', 'not_found');
    throw new HttpError(403, 'Only the person answering, or a manager, can release this guest.', 'not_owner');
  }
  const conversation = await getConversation(params.restaurantId, params.conversationId);
  if (!conversation) throw new HttpError(404, 'Conversation not found.', 'not_found');
  await emitEvent(null, {
    restaurantId: params.restaurantId,
    channel: 'messages',
    kind: 'conversation.released',
    entityId: params.conversationId,
    payload: { staffUserId: params.staffUserId },
  });
  return conversation;
}

export async function markConversationRead(restaurantId: string, conversationId: string): Promise<void> {
  await query('update conversations set unread_for_staff = false where restaurant_id = $1 and id = $2', [
    restaurantId,
    conversationId,
  ]);
}

export async function setConversationStatus(
  restaurantId: string,
  conversationId: string,
  status: 'open' | 'closed',
): Promise<void> {
  await query('update conversations set status = $3 where restaurant_id = $1 and id = $2', [
    restaurantId,
    conversationId,
    status,
  ]);
}

/** Most recent conversation for a returning customer, so chat feels continuous. */
export async function latestConversationFor(params: {
  restaurantId: string;
  customerId: string;
}): Promise<string | null> {
  const row = await queryOne<{ id: string }>(
    `select id from conversations where restaurant_id = $1 and customer_id = $2
      order by last_message_at desc limit 1`,
    [params.restaurantId, params.customerId],
  );
  return row?.id ?? null;
}
