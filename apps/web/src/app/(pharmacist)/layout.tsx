'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Boxes } from 'lucide-react';
import { LocaleShell } from '@/components/locale-shell';

export default function PharmacistLayout({ children }: { children: React.ReactNode }) {
  const t = useTranslations('nav');
  return (
    <LocaleShell>
      <div className="min-h-dvh md:grid md:grid-cols-[240px_1fr]">
        <aside className="hidden border-r border-border bg-surface p-4 md:block">
          <span className="block text-lg font-bold text-primary">TenaBridge</span>
          <Link href="/pharmacist/inventory" className="mt-6 flex min-h-11 items-center gap-3 rounded-xl px-3 text-primary-soft md:bg-primary-soft">
            <Boxes size={20} aria-hidden="true" />
            {t('inventory')}
          </Link>
        </aside>
        <main className="pb-20 md:pb-0">{children}</main>
      </div>
    </LocaleShell>
  );
}
