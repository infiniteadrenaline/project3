import { ok, readJson, route } from '@/lib/api';
import { loginSchema } from '@/lib/validation';
import { authenticateCustomer } from '@/lib/customer-accounts';
import { assertAuthBudget, assertNotLockedOut, recordAuthFailure, recordFailedLogin } from '@/lib/auth-guard';
import { HttpError } from '@/lib/auth';

export const runtime = 'nodejs';

export const POST = route(async (req) => {
  assertAuthBudget(req, 'customer_login');
  const body = loginSchema.parse(await readJson(req));
  // The account is platform-wide, so the lock-out key is the address alone.
  const key = `customer:${body.email}`;
  await assertNotLockedOut(key);

  try {
    const account = await authenticateCustomer({
      email: body.email,
      password: body.password,
      userAgent: req.headers.get('user-agent') ?? undefined,
    });
    return ok({ customer: account });
  } catch (error) {
    if (error instanceof HttpError && error.code === 'invalid_credentials') {
      recordAuthFailure(req, 'customer_login');
      await recordFailedLogin(null, key, 'invalid_credentials');
    }
    throw error;
  }
});
