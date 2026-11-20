import { NextResponse } from 'next/server';
import { getStaffSession } from '@/lib/auth';
import { HttpError } from '@/lib/auth';

/** Page-level guard: redirects anonymous visitors to the staff sign-in screen. */
export function redirectToLogin(next: string) {
  const url = new URL('/staff/login', 'http://localhost');
  url.searchParams.set('next', next);
  return NextResponse.redirect(new URL(`${url.pathname}${url.search}`, 'http://localhost'));
}

export async function requireStaffPage(allowed?: string[]) {
  const staff = await getStaffSession();
  if (!staff) throw new HttpError(401, 'unauthenticated');
  if (allowed && !allowed.includes(staff.role)) throw new HttpError(403, 'forbidden');
  return staff;
}
