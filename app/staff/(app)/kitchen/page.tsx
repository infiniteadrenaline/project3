import { ToastProvider } from '@/components/ui/Toast';
import { KitchenBoard } from './KitchenBoard';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Kitchen' };

export default function KitchenPage() {
  return (
    <ToastProvider>
      <KitchenBoard />
    </ToastProvider>
  );
}
