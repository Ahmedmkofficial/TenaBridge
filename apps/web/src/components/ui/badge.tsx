import type { HTMLAttributes } from 'react';
import { CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { StockLevel } from '@/lib/types';

type BadgeVariant =
  | 'default'
  | 'primary'
  | 'secondary'
  | 'accent'
  | 'success'
  | 'warning'
  | 'destructive'
  | 'info';

export type BadgeProps = HTMLAttributes<HTMLSpanElement> & {
  variant?: BadgeVariant;
};

export function Badge({ className, variant = 'default', ...props }: BadgeProps) {
  const variants: Record<BadgeVariant, string> = {
    default: 'border-border bg-muted text-foreground',
    primary: 'border-primary/20 bg-primary text-primary-foreground',
    secondary: 'border-primary/20 bg-secondary text-secondary-foreground',
    accent: 'border-accent/40 bg-accent text-accent-foreground',
    success: 'border-success/25 bg-success-soft text-success',
    warning: 'border-warning/30 bg-warning-soft text-warning',
    destructive: 'border-destructive/30 bg-destructive-soft text-destructive',
    info: 'border-info/30 bg-info-soft text-info',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold leading-5',
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}

export function StockBadge({
  level,
  label,
  className,
}: {
  level: StockLevel;
  label: string;
  className?: string;
}) {
  const config =
    level === 'IN_STOCK'
      ? { variant: 'success' as const, Icon: CheckCircle2 }
      : level === 'LOW_STOCK'
        ? { variant: 'warning' as const, Icon: AlertTriangle }
        : { variant: 'destructive' as const, Icon: XCircle };

  const { variant, Icon } = config;
  return (
    <Badge variant={variant} className={className}>
      <Icon size={14} aria-hidden="true" />
      <span>{label}</span>
    </Badge>
  );
}
