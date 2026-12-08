import { query, queryOne, isUniqueViolation } from './db';
import {
  HttpError,
  hashPassword,
  startCustomerSession,
  verifyPassword,
  type CustomerSession,
} from './auth';

/**
 * Customer identity, split in two.
 *
 * An *account* is the person: one email, one password, valid everywhere on the
 * platform. A *customer* row is that person at one restaurant: it owns their
 * orders, bookings and threads there, and it is what the restaurant's own
 * tables point at.
 *
 * Keeping them apart is what lets one login follow a person between
 * restaurants without merging two businesses' data. Every query that reads a
 * restaurant's records filters on `customer_id` from that restaurant's profile,
 * never on the account.
 */

export type CustomerAccount = {
  id: string;
  email: string;
  name: string;
  phone: string | null;
};

/**
 * Returns this account's profile at a restaurant, creating it on first use.
 *
 * A profile is created lazily rather than at sign-up because sign-up happens
 * before any restaurant is known: a person registers once and may then visit
 * three restaurants on the platform. The row carries no credential — the
 * password lives on the account — so creating one grants no access on its own.
 */
export async function customerProfileFor(params: {
  restaurantId: string;
  account: CustomerSession;
}): Promise<{ id: string }> {
  const existing = await queryOne<{ id: string }>(
    'select id from customers where restaurant_id = $1 and account_id = $2',
    [params.restaurantId, params.account.accountId],
  );
  if (existing) return existing;

  try {
    const rows = await query<{ id: string }>(
      `insert into customers (restaurant_id, account_id, email, name, phone)
       values ($1,$2,$3,$4,$5)
       returning id`,
      [params.restaurantId, params.account.accountId, params.account.email, params.account.name, params.account.phone],
    );
    return rows[0];
  } catch (error) {
    // Two tabs opening the same restaurant at once both miss the select above.
    // The unique key on (restaurant_id, email) makes the loser's insert fail, so
    // re-read instead of surfacing a conflict the person did not cause.
    if (isUniqueViolation(error)) {
      const raced = await queryOne<{ id: string }>(
        'select id from customers where restaurant_id = $1 and account_id = $2',
        [params.restaurantId, params.account.accountId],
      );
      if (raced) return raced;
    }
    throw error;
  }
}

export type RegistrationInput = { name: string; email: string; password: string; phone?: string };

/**
 * Creates a platform account and signs it in.
 *
 * The password is hashed before the insert so a failure leaves no partial row,
 * and the unique index on `lower(email)` is the real guard against duplicates —
 * a check-then-insert would still race two simultaneous sign-ups.
 */
export async function registerCustomerAccount(input: RegistrationInput, userAgent?: string): Promise<CustomerAccount> {
  const passwordHash = await hashPassword(input.password);
  try {
    const rows = await query<CustomerAccount>(
      `insert into customer_accounts (email, name, phone, password_hash)
       values ($1,$2,$3,$4)
       returning id, email, name, phone`,
      [input.email, input.name, input.phone ?? null, passwordHash],
    );
    const account = rows[0];
    await startCustomerSession({ customerAccountId: account.id, userAgent });
    return account;
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new HttpError(409, 'An account with this email already exists. Please sign in instead.', 'email_taken');
    }
    throw error;
  }
}

/**
 * Verifies credentials and opens a session.
 *
 * The same message is returned for an unknown email and a wrong password so the
 * endpoint cannot be used to discover which addresses have accounts.
 */
export async function authenticateCustomer(input: {
  email: string;
  password: string;
  userAgent?: string;
}): Promise<CustomerAccount> {
  const account = await queryOne<CustomerAccount & { password_hash: string; status: string }>(
    `select id, email, name, phone, password_hash, status
       from customer_accounts where lower(email) = $1`,
    [input.email],
  );

  const valid = account ? await verifyPassword(input.password, account.password_hash) : false;
  if (!account || !valid) {
    throw new HttpError(401, 'That email and password do not match.', 'invalid_credentials');
  }
  if (account.status !== 'active') {
    throw new HttpError(403, 'This account has been disabled. Contact the restaurant.', 'account_disabled');
  }

  await query('update customer_accounts set last_login_at = now() where id = $1', [account.id]);
  await startCustomerSession({ customerAccountId: account.id, userAgent: input.userAgent });
  return { id: account.id, email: account.email, name: account.name, phone: account.phone };
}

/** Updates the details that are shared by every restaurant profile. */
export async function updateCustomerAccount(
  accountId: string,
  input: { name?: string; phone?: string | null },
): Promise<CustomerAccount> {
  const rows = await query<CustomerAccount>(
    `update customer_accounts
        set name = coalesce($2, name),
            phone = coalesce($3, phone)
      where id = $1
      returning id, email, name, phone`,
    [accountId, input.name ?? null, input.phone === undefined ? null : input.phone],
  );
  if (!rows[0]) throw new HttpError(404, 'Account not found.', 'not_found');

  // Profiles keep their own copy of the name for historical rows (an order's
  // guest_name is a snapshot), but the live name should follow the account so
  // the floor sees the current one on new activity.
  await query('update customers set name = $2, phone = coalesce($3, phone) where account_id = $1', [
    accountId,
    input.name ?? null,
    input.phone === undefined ? null : input.phone,
  ]);
  return rows[0];
}
