'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/client';

export function OwnerSignOut() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await api('/api/auth/owner/logout', { method: 'POST' });
        } finally {
          router.replace('/owner/login');
          router.refresh();
        }
      }}
      className="rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-ink-500 hover:bg-cream-200/70 hover:text-ink-900 disabled:opacity-50"
    >
      Sign out
    </button>
  );
}
