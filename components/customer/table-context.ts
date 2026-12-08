'use client';

import { useEffect, useState } from 'react';

const STORAGE_KEY = 'restaurant.table.v1';

export type TableContext = { token: string; label: string };

/**
 * A guest who scanned a table QR should stay attached to that table for the
 * rest of the visit, including after wandering off to browse the menu.
 */
export function rememberTable(context: TableContext | null): void {
  try {
    if (context) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(context));
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Private-mode storage failures must not block ordering.
  }
}

export function useRememberedTable(): TableContext | null {
  const [table, setTable] = useState<TableContext | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) setTable(JSON.parse(raw) as TableContext);
    } catch {
      // Ignore malformed storage.
    }
  }, []);

  return table;
}
