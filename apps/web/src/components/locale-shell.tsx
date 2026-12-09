'use client';

import type { ReactNode } from 'react';
import { LanguageSwitcher } from '@/components/language-switcher';

export function LocaleShell({ children }: { children: ReactNode }) {
  return (
    <div>
      <div className="fixed right-4 top-4 z-50 rounded-xl border border-border bg-surface shadow-sm">
        <LanguageSwitcher />
      </div>
      {children}
    </div>
  );
}
