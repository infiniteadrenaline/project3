'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toast';
import { clsx } from '@/lib/clsx';

type Table = {
  id: string;
  label: string;
  zone: string | null;
  seats: number;
  qr_token: string;
  is_active: boolean;
};

export function TablesManager({ slug, appUrl }: { slug: string; appUrl: string }) {
  const toast = useToast();
  const [tables, setTables] = useState<Table[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<{ id: string | null; label: string; zone: string; seats: number } | null>(null);
  const [qr, setQr] = useState<Table | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const data = await api<{ tables: Table[] }>(`/api/manager/${slug}/tables`);
    setTables(data.tables);
  }, []);

  useEffect(() => {
    load()
      .catch(() => toast.push('Could not load tables.', 'error'))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  const save = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      const body = { label: editing.label.trim(), zone: editing.zone.trim() || undefined, seats: editing.seats, isActive: true };
      if (editing.id) {
        await api(`/api/manager/${slug}/tables/${editing.id}`, { method: 'PATCH', body });
      } else {
        await api(`/api/manager/${slug}/tables`, { method: 'POST', body });
      }
      await load();
      setEditing(null);
      toast.push('Table saved', 'success');
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  const rotate = async (table: Table) => {
    if (!window.confirm(`Print a new QR code for table ${table.label}? The old code stops working.`)) return;
    try {
      await api(`/api/manager/${slug}/tables/${table.id}`, { method: 'POST' });
      await load();
      toast.push('QR code rotated — print the new one', 'info');
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    }
  };

  const remove = async (table: Table) => {
    if (!window.confirm(`Delete table ${table.label}? Past orders keep their record.`)) return;
    try {
      await api(`/api/manager/${slug}/tables/${table.id}`, { method: 'DELETE' });
      await load();
      toast.push('Table deleted', 'info');
    } catch (error) {
      toast.push(errorMessage(error), 'error');
    }
  };

  if (loading) return <p className="py-10 text-center text-sm text-ink-500">Loading tables…</p>;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink-900">Tables & QR codes</h1>
          <p className="mt-1 text-[13.5px] text-ink-500">
            Each table has its own link. A guest who scans it orders straight to that table — no searching for a
            table number.
          </p>
        </div>
        <Button size="sm" onClick={() => setEditing({ id: null, label: '', zone: '', seats: 2 })}>
          Add table
        </Button>
      </header>

      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {tables.map((table) => (
          <div key={table.id} className="rounded-xl bg-white p-4 ring-1 ring-cream-200">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-display text-lg font-semibold text-ink-900">Table {table.label}</p>
                <p className="text-[12px] text-ink-500">
                  {table.seats} seats{table.zone ? ` · ${table.zone}` : ''}
                </p>
              </div>
              <span
                className={clsx(
                  'rounded-full px-2 py-0.5 text-[10.5px] font-semibold',
                  table.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-zinc-100 text-zinc-600',
                )}
              >
                {table.is_active ? 'Active' : 'Inactive'}
              </span>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => setQr(table)}>
                QR code
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setEditing({ id: table.id, label: table.label, zone: table.zone ?? '', seats: table.seats })}
              >
                Edit
              </Button>
              <button
                type="button"
                onClick={() => rotate(table)}
                className="px-1 text-[12px] font-medium text-ink-500 hover:text-ink-900"
              >
                Rotate
              </button>
              <button
                type="button"
                onClick={() => remove(table)}
                className="px-1 text-[12px] font-medium text-ink-500 hover:text-red-700"
              >
                Delete
              </button>
            </div>
          </div>
        ))}
      </div>

      <Sheet
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'Edit table' : 'Add a table'}
        footer={
          <Button className="w-full" loading={saving} onClick={save} disabled={!editing?.label.trim()}>
            Save table
          </Button>
        }
      >
        {editing ? (
          <div className="space-y-3.5">
            <Field label="Label" required hint="What guests see, e.g. 12 or Patio 3.">
              <Input value={editing.label} onChange={(event) => setEditing({ ...editing, label: event.target.value })} />
            </Field>
            <Field label="Zone">
              <Input
                value={editing.zone}
                onChange={(event) => setEditing({ ...editing, zone: event.target.value })}
                placeholder="Main room, terrace…"
              />
            </Field>
            <Field label="Seats" required>
              <Input
                type="number"
                min={1}
                max={40}
                value={editing.seats}
                onChange={(event) => setEditing({ ...editing, seats: Number(event.target.value) })}
              />
            </Field>
          </div>
        ) : null}
      </Sheet>

      <Sheet
        open={Boolean(qr)}
        onClose={() => setQr(null)}
        title={qr ? `Table ${qr.label}` : ''}
        description="Print this and place it on the table."
      >
        {qr ? (
          <div className="space-y-3 text-center">
            <img
              src={`/api/qr?data=${encodeURIComponent(`${appUrl}/restaurant/t/${qr.qr_token}`)}`}
              alt={`QR code for table ${qr.label}`}
              className="mx-auto size-52 rounded-xl bg-white p-2 ring-1 ring-cream-300"
            />
            <p className="text-[12.5px] break-all text-ink-500">{`${appUrl}/restaurant/t/${qr.qr_token}`}</p>
            <div className="flex justify-center gap-2">
              <a
                href={`/api/qr?data=${encodeURIComponent(`${appUrl}/restaurant/t/${qr.qr_token}`)}&download=1`}
                download={`table-${qr.label}-qr.png`}
                className="inline-flex h-10 items-center rounded-xl bg-ink-900 px-4 text-[13px] font-semibold text-cream-50"
              >
                Download PNG
              </a>
            </div>
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}
