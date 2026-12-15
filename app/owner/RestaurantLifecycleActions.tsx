'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/client';

export function RestaurantLifecycleActions({ id, archived }: { id: string; archived: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const act = async () => {
    if (!archived && !window.confirm('Remove this restaurant from your active workspace? Its public site will go offline, but its orders, reservations and history will be kept. You can restore it later.')) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/api/owner/restaurants/${id}`, { method: archived ? 'PATCH' : 'DELETE' });
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={() => void act()}
        disabled={busy}
        className="rounded-lg px-3 py-2 text-[12px] font-medium text-ink-600 ring-1 ring-cream-300 transition hover:bg-cream-100 disabled:opacity-50"
      >
        {busy ? 'Please wait…' : archived ? 'Restore' : 'Remove'}
      </button>
      {error ? <p role="alert" className="max-w-48 text-right text-[11px] text-red-700">{error}</p> : null}
    </div>
  );
}
