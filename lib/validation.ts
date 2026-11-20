import { z } from 'zod';

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Enter a valid email address.')
  .max(254)
  .email('Enter a valid email address.');

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(200, 'Password is too long.');

export const nameSchema = z.string().trim().min(1, 'Please enter a name.').max(120);

export const phoneSchema = z
  .string()
  .trim()
  .max(40)
  .regex(/^[+()\-\s0-9.]*$/, 'Enter a valid phone number.')
  .optional()
  .or(z.literal('').transform(() => undefined));

export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a valid date.');
export const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter a valid time.');

export const staffRoleSchema = z.enum(['manager', 'waiter', 'kitchen']);

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Enter your password.'),
});

export const customerSignupSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  phone: phoneSchema,
  password: passwordSchema,
});

export const reservationSchema = z.object({
  guestName: nameSchema,
  guestEmail: emailSchema,
  guestPhone: phoneSchema,
  partySize: z.coerce.number().int().min(1, 'Party size must be at least 1.').max(50),
  date: dateSchema,
  time: timeSchema,
  notes: z.string().trim().max(1000).optional().or(z.literal('').transform(() => undefined)),
});

export const orderItemSchema = z.object({
  menuItemId: z.string().uuid('Invalid menu item.'),
  quantity: z.coerce.number().int().min(1, 'Quantity must be at least 1.').max(50),
  notes: z.string().trim().max(500).optional().or(z.literal('').transform(() => undefined)),
  optionIds: z.array(z.string().uuid()).max(20).default([]),
});

export const orderSchema = z.object({
  channel: z.enum(['advance', 'dine_in', 'takeaway']),
  guestName: nameSchema,
  guestEmail: emailSchema.optional(),
  guestPhone: phoneSchema,
  tableToken: z.string().trim().max(64).optional(),
  tableLabel: z.string().trim().max(40).optional(),
  /** Accepts a full timestamp or a local HH:MM slot, which is resolved server-side. */
  arrivalTime: z
    .union([z.string().datetime({ offset: true }), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)])
    .optional()
    .or(z.literal('').transform(() => undefined)),
  notes: z.string().trim().max(1000).optional().or(z.literal('').transform(() => undefined)),
  reservationId: z.string().uuid().optional(),
  items: z.array(orderItemSchema).min(1, 'Your order is empty.').max(60),
});

export const messageSchema = z.object({
  body: z.string().trim().min(1, 'Write a message first.').max(4000, 'Message is too long.'),
});

export const startConversationSchema = z.object({
  guestName: nameSchema,
  guestEmail: emailSchema.optional(),
  subject: z.string().trim().max(120).optional(),
  body: z.string().trim().min(1, 'Write a message first.').max(4000),
});
