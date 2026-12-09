import type { ReactNode } from 'react';
import { LanguageSwitcher } from '@/components/language-switcher';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-dvh bg-bg p-4 sm:p-8">
      <div className="mx-auto max-w-md">
        <div className="mb-6 flex items-center justify-between">
          <span className="text-xl font-bold text-primary">TenaBridge</span>
          <LanguageSwitcher />
        </div>
        {children}
      </div>
    </main>
  );
}
