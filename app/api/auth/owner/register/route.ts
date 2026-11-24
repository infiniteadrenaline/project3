import { ok, readJson, route } from '@/lib/api';
import { ownerRegisterSchema } from '@/lib/validation';
import { authenticateOwner, registerPlatformAccount } from '@/lib/platform-auth';
import { assertAuthBudget } from '@/lib/auth-guard';

export const runtime = 'nodejs';

/**
 * Owner self-registration.
 *
 * Deliberately independent of any restaurant: this must succeed on a database
 * where no restaurant has been created yet. There is no approval queue for
 * platform owners, and a session is opened immediately so the next step —
 * creating a restaurant — needs no second sign-in.
 */
export const POST = route(async (req) => {
  assertAuthBudget(req, 'owner_register');

  const body = ownerRegisterSchema.parse(await readJson(req));

  const account = await registerPlatformAccount({
    name: body.name,
    email: body.email,
    password: body.password,
  });

  await authenticateOwner({
    email: body.email,
    password: body.password,
    userAgent: req.headers.get('user-agent') ?? undefined,
  });

  return ok({ owner: account }, { status: 201 });
});
