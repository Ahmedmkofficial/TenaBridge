'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { AlertCircle, SearchX, WifiOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export function LoadingSkeleton({ count = 3, className }: { count?: number; className?: string }) {
  return (
    <div className={cn('space-y-3', className)} aria-busy="true" aria-live="polite">
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className="h-28 animate-pulse rounded-2xl border border-border bg-surface p-5"
        >
          <div className="h-4 w-2/5 rounded bg-muted" />
          <div className="mt-3 h-3 w-3/5 rounded bg-muted" />
          <div className="mt-4 flex gap-3">
            <div className="h-6 w-24 rounded-full bg-muted" />
            <div className="h-6 w-20 rounded-full bg-muted" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function PageLoadingState({ label }: { label: string }) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <p className="mb-4 text-sm font-medium text-muted-foreground">{label}</p>
      <LoadingSkeleton count={3} />
    </div>
  );
}

export function EmptyState({
  title,
  description,
  icon,
  action,
  className,
}: {
  title: string;
  description: string;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn('flex flex-col items-center justify-center py-10 text-center', className)}>
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-secondary text-secondary-foreground">
        {icon ?? <SearchX size={24} aria-hidden="true" />}
      </div>
      <h3 className="text-base font-semibold text-foreground">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-muted-foreground">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </Card>
  );
}

export function ErrorState({
  title,
  message,
  onRetry,
  retryLabel,
  className,
}: {
  title: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}) {
  return (
    <Card
      role="alert"
      className={cn(
        'flex flex-col items-start gap-3 border-destructive/30 bg-destructive-soft/50 sm:flex-row sm:items-center sm:justify-between',
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <AlertCircle size={20} className="mt-0.5 shrink-0 text-destructive" aria-hidden="true" />
        <div>
          <h3 className="text-base font-semibold text-foreground">{title}</h3>
          <p className="mt-0.5 text-sm text-muted-foreground">{message}</p>
        </div>
      </div>
      {onRetry && retryLabel ? (
        <Button variant="outline" size="sm" onClick={onRetry} className="shrink-0">
          {retryLabel}
        </Button>
      ) : null}
    </Card>
  );
}

export function OfflineBanner() {
  const t = useTranslations('common');
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    setOffline(!window.navigator.onLine);
    const goOffline = () => setOffline(true);
    const goOnline = () => setOffline(false);
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="border-b border-warning/30 bg-warning-soft px-4 py-2.5 text-sm font-medium text-warning"
    >
      <div className="mx-auto flex max-w-6xl items-center gap-2">
        <WifiOff size={16} className="shrink-0" aria-hidden="true" />
        <span>{t('offlineBanner')}</span>
      </div>
    </div>
  );
}
