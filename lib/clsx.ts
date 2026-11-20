import { clsx as clsxBase, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Merges conditional classes and de-duplicates conflicting Tailwind utilities. */
export function clsx(...inputs: ClassValue[]): string {
  return twMerge(clsxBase(inputs));
}

export type { ClassValue };
