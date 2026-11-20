import { STAFF_COOKIE, endSession } from '@/lib/auth';
import { ok, route } from '@/lib/api';

export const runtime = 'nodejs';

export const POST = route(async () => {
  await endSession(STAFF_COOKIE);
  return ok({ ok: true });
});
