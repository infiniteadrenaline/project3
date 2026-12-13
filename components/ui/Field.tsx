'use client';

import { clsx, type ClassValue } from '@/lib/clsx';
import { useId, type ComponentProps, type ReactNode } from 'react';

/*
 * Underline fields, as in the reference.
 *
 * A rule rather than a box: it keeps a form looking like a printed form and
 * stops a long page of inputs reading as a stack of grey rectangles. The focus
 * state moves the rule to gold, which is the only colour change needed.
 */
const fieldBase =
  'w-full border-0 border-b border-[rgb(24_23_20_/_0.28)] bg-transparent px-0 py-2.5 text-[15px] text-ink ' +
  'placeholder:text-ink-soft/60 transition-colors focus:border-gold focus:outline-none ' +
  'disabled:text-ink-soft';

export function Field({
  label,
  hint,
  error,
  className,
  children,
  required,
  htmlFor,
}: {
  label?: string;
  hint?: string;
  error?: string;
  className?: ClassValue;
  children: ReactNode;
  required?: boolean;
  htmlFor?: string;
}) {
  return (
    <div className={clsx('space-y-2', className)}>
      {label ? (
        <label htmlFor={htmlFor} className="block text-[9px] tracking-[0.17em] text-ink-soft uppercase">
          {label}
          {required ? <span className="text-gold-deep"> *</span> : null}
        </label>
      ) : null}
      {children}
      {error ? (
        <p className="text-[12px] text-red-700" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-[12px] text-ink-soft">{hint}</p>
      ) : null}
    </div>
  );
}

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input {...props} className={clsx(fieldBase, className)} />;
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea {...props} className={clsx(fieldBase, 'min-h-24 resize-y', className)} />;
}

export function Select({ className, children, ...props }: ComponentProps<'select'>) {
  return (
    <select {...props} className={clsx(fieldBase, 'appearance-none bg-[length:1rem] pr-9', className)}
      style={{
        backgroundImage:
          "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24' stroke='%235c5851' stroke-width='2'%3E%3Cpath stroke-linecap='round' stroke-linejoin='round' d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",
        backgroundRepeat: 'no-repeat',
        backgroundPosition: 'right 0.75rem center',
      }}
    >
      {children}
    </select>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <label htmlFor={id} className="block text-[13.5px] text-ink">
          {label}
        </label>
        {description ? <p className="mt-1 text-[12px] text-ink-soft">{description}</p> : null}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={clsx(
          'relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors',
          checked ? 'bg-gold' : 'bg-[rgb(24_23_20_/_0.22)]',
          disabled && 'opacity-50',
        )}
      >
        <span
          className={clsx(
            'inline-block size-5 rounded-full bg-white shadow transition-transform',
            checked ? 'translate-x-5.5' : 'translate-x-0.5',
          )}
        />
      </button>
    </div>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  size = 'md',
  className,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
  size?: 'sm' | 'md';
  className?: ClassValue;
}) {
  return (
    <div className={clsx('inline-flex border border-[rgb(24_23_20_/_0.22)]', className)} role="tablist">
      {options.map((option) => (
        <button
          key={option.value}
          role="tab"
          aria-selected={value === option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={clsx(
            'tracking-[0.14em] uppercase transition-colors',
            size === 'sm' ? 'px-2.5 py-1.5 text-[9px]' : 'px-3.5 py-2 text-[10px]',
            value === option.value ? 'bg-ink text-paper' : 'text-ink-soft hover:text-ink',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
