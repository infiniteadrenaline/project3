'use client';

import { useEffect } from 'react';
import { rememberTable } from './table-context';

/** Records the scanned table so checkout still knows where the guest is sitting. */
export function RememberTable({ token, label }: { token: string; label: string }) {
  useEffect(() => {
    rememberTable({ token, label });
  }, [token, label]);
  return null;
}
