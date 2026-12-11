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

/** Every staff account is one person; there is no shared or device role. */
export const staffRoleSchema = z.enum(['manager', 'waiter', 'kitchen']);

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Enter your password.'),
  /**
   * Set only when the previous attempt reported `choose_restaurant`, i.e. the
   * same email and password are valid at more than one restaurant.
   */
  restaurantSlug: z.string().trim().min(1).max(60).optional(),
  /**
   * The browser is a floor tablet or counter terminal. Recorded on the session
   * so the UI can offer "switch operator"; it grants no extra permission.
   */
  sharedDevice: z.boolean().optional(),
});

/** Signing in on an already-trusted shared device with a shift PIN. */
export const pinLoginSchema = z.object({
  email: emailSchema,
  pin: z.string().regex(/^\d{4,6}$/, 'Enter your 4 to 6 digit PIN.'),
  restaurantSlug: z.string().trim().min(1).max(60).optional(),
});

export const customerSignupSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  phone: phoneSchema,
  password: passwordSchema,
});

/**
 * Owner registration. `confirmPassword` is checked here rather than in the
 * component so a direct API call cannot skip the confirmation step.
 */
export const ownerRegisterSchema = z
  .object({
    name: nameSchema,
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string().min(1, 'Please confirm your password.'),
  })
  .refine((value) => value.password === value.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

/** A restaurant's URL name: the tenant key every storefront path and API call carries. */
export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, 'Enter a URL name.')
  .max(60)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and single hyphens.');

/** A new restaurant's minimum viable identity. Everything else is configured later. */
export const restaurantCreateSchema = z.object({
  name: nameSchema.max(120),
  slug: slugSchema,
  city: z.string().trim().max(120).optional().or(z.literal('').transform(() => undefined)),
  /*
   * Required on purpose. A default here is what let migration 002 silently put
   * every existing restaurant in UTC; the zone is load-bearing for opening hours
   * and reservations, so the caller has to state it.
   */
  timezone: z
    .string()
    .trim()
    .min(1, 'Enter the restaurant\'s timezone.')
    .max(64)
    .refine((zone) => {
      try {
        new Intl.DateTimeFormat('en-US', { timeZone: zone });
        return true;
      } catch {
        return false;
      }
    }, 'Use a timezone name like America/Los_Angeles.'),
});

/**
 * A customer's booking request.
 *
 * Contact details are optional because the signed-in account supplies them: the
 * route fills any blank field from the account rather than trusting what the
 * form posted, so a booking always belongs to the person who made it.
 */
export const reservationSchema = z.object({
  guestName: nameSchema.optional(),
  guestEmail: emailSchema.optional(),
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

/** Contact details come from the signed-in account; see `reservationSchema`. */
export const orderSchema = z.object({
  channel: z.enum(['advance', 'dine_in', 'takeaway']),
  guestName: nameSchema.optional(),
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
  guestName: nameSchema.optional(),
  guestEmail: emailSchema.optional(),
  subject: z.string().trim().max(120).optional(),
  body: z.string().trim().min(1, 'Write a message first.').max(4000),
});
