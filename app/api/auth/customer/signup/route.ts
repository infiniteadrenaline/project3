import { ok, readJson, route, rateLimit, clientIp } from '@/lib/api';
import { customerSignupSchema } from '@/lib/validation';
import { registerCustomerAccount } from '@/lib/customer-accounts';

export const runtime = 'nodejs';

export const POST = route(async (req) => {
  rateLimit(`customer_signup:${clientIp(req)}`, 10, 60 * 60_000);
  const body = customerSignupSchema.parse(await readJson(req));
  const account = await registerCustomerAccount(
    { name: body.name, email: body.email, password: body.password, phone: body.phone },
    req.headers.get('user-agent') ?? undefined,
  );
  return ok({ customer: account }, { status: 201 });
});
