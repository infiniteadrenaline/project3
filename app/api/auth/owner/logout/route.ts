import { ok, route } from '@/lib/api';
import { endOwnerSession } from '@/lib/platform-auth';

export const runtime = 'nodejs';

export const POST = route(async () => {
  await endOwnerSession();
  return ok({ ok: true });
});
