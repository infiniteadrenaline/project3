import { redirect } from 'next/navigation';
import { getCustomerSession, type CustomerSession } from '@/lib/auth';

/**
 * Gate for the customer storefront.
 *
 * The customer experience is account-based: messaging, booking and ordering all
 * write rows that belong to a person, so there is no anonymous path to fall back
 * on. An unauthenticated visitor is sent to sign-in with the page they wanted,
 * so they land back where they were — including a table's QR link.
 */
export async function requireCustomerPage(next: string): Promise<CustomerSession> {
  const customer = await getCustomerSession();
  if (!customer) redirect(`/login/customer?next=${encodeURIComponent(next)}`);
  return customer;
}
