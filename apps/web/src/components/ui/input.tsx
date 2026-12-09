'use client';

import { useState, type InputHTMLAttributes, type SelectHTMLAttributes } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils';

const baseFieldStyles =
  'w-full min-h-11 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-base text-foreground placeholder:text-muted-subtle transition focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:cursor-not-allowed disabled:opacity-60';

export type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  hasError?: boolean | undefined;
};

export function Input({ className, hasError, ...props }: InputProps) {
  return (
    <input
      aria-invalid={hasError || undefined}
      className={cn(
        baseFieldStyles,
        hasError && 'border-destructive focus:border-destructive focus:ring-destructive/25',
        className,
      )}
      {...props}
    />
  );
}

export type PasswordInputProps = Omit<InputProps, 'type'> & {
  showLabel: string;
  hideLabel: string;
};

export function PasswordInput({
  className,
  hasError,
  showLabel,
  hideLabel,
  ...props
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <Input
        type={visible ? 'text' : 'password'}
        hasError={hasError}
        className={cn('pr-12', className)}
        {...props}
      />
      <button
        type="button"
        onClick={() => setVisible((current) => !current)}
        aria-label={visible ? hideLabel : showLabel}
        aria-pressed={visible}
        className="absolute right-1 top-1/2 inline-flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground transition hover:text-foreground"
      >
        {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
      </button>
    </div>
  );
}

export type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & {
  hasError?: boolean | undefined;
};

export function Select({ className, hasError, children, ...props }: SelectProps) {
  return (
    <select
      aria-invalid={hasError || undefined}
      className={cn(
        baseFieldStyles,
        'pr-8',
        hasError && 'border-destructive focus:border-destructive focus:ring-destructive/25',
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}
