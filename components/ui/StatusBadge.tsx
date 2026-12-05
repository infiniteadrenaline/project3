import { clsx, type ClassValue } from '@/lib/clsx';

export type Status =
  | 'submitted'
  | 'accepted'
  | 'preparing'
  | 'ready'
  | 'completed'
  | 'rejected'
  | 'cancelled'
  | 'pending'
  | 'confirmed'
  | 'seated';

/**
 * Inside a themed storefront the badge reads its colours from the variables
 * `themeStyle` emits for this background, so the hue stays semantic (amber for
 * pending, red for rejected) while the tint stays legible on a dark page. That
 * rule lives in globals.css under `.site-scope`; outside a theme the static
 * classes below are what render, which is why the manager console is unchanged.
 */
const STATUS_STYLES: Record<string, string> = {
  submitted: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  accepted: 'bg-blue-50 text-blue-800 ring-blue-600/20',
  preparing: 'bg-violet-50 text-violet-800 ring-violet-600/20',
  ready: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20',
  completed: 'bg-zinc-100 text-zinc-700 ring-zinc-500/20',
  rejected: 'bg-red-50 text-red-800 ring-red-600/20',
  cancelled: 'bg-zinc-100 text-zinc-600 ring-zinc-500/20',
  pending: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  confirmed: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20',
  seated: 'bg-blue-50 text-blue-800 ring-blue-600/20',
};

const STATUS_LABELS: Record<string, string> = {
  submitted: 'New',
  accepted: 'Accepted',
  preparing: 'Preparing',
  ready: 'Ready',
  completed: 'Completed',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
  pending: 'Awaiting confirmation',
  confirmed: 'Confirmed',
  seated: 'Seated',
};

export function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status;
}

export function StatusBadge({
  status,
  className,
  size = 'md',
}: {
  status: string;
  className?: ClassValue;
  size?: 'sm' | 'md';
}) {
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 rounded-full font-medium ring-1 ring-inset whitespace-nowrap',
        'site-status',
        `status-${status in STATUS_STYLES ? status : 'completed'}`,
        size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs',
        STATUS_STYLES[status] ?? 'bg-zinc-100 text-zinc-700 ring-zinc-500/20',
        className,
      )}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {statusLabel(status)}
    </span>
  );
}

export function channelLabel(channel: string): string {
  return channel === 'dine_in' ? 'Dine-in' : channel === 'advance' ? 'Before arrival' : 'Takeaway';
}
