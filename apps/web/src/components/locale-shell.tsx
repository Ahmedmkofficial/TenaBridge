'use client';

import type { ReactNode } from 'react';
import { LanguageSwitcher } from '@/components/language-switcher';
import { ThemeToggle } from '@/components/theme-toggle';
import { OfflineBanner } from '@/components/ui/states';
import { updateMyLocale } from '@/lib/api-client';

export function LocaleShell({
  children,
  headerStart,
  headerEnd,
}: {
  children: ReactNode;
  headerStart?: ReactNode;
  headerEnd?: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <OfflineBanner />
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">{headerStart}</div>
          <div className="flex shrink-0 items-center gap-2">
            {headerEnd}
            <ThemeToggle />
            <LanguageSwitcher onLocaleSelect={(loc) => void updateMyLocale(loc)} />
          </div>
        </div>
      </header>
      <div className="flex-1">{children}</div>
    </div>
  );
}
