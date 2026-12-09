'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Home, Search, Pill, CalendarCheck, User } from 'lucide-react';
import { LocaleShell } from '@/components/locale-shell';

export default function PatientLayout({ children }: { children: React.ReactNode }) {
  const t = useTranslations('nav');
  const items = [
    { href: '/patient', label: t('home'), icon: Home },
    { href: '/patient/search', label: t('search'), icon: Search },
    { href: '/patient/medications', label: t('medications'), icon: Pill },
    { href: '/patient/reservations', label: t('reservations'), icon: CalendarCheck },
    { href: '/patient/profile', label: t('profile'), icon: User },
  ];

  return (
    <LocaleShell>
      <div className="min-h-dvh pb-20">
        {children}
        <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface px-2 pb-safe" aria-label={t('home')}>
          <div className="mx-auto grid max-w-lg grid-cols-5">
            {items.map(({ href, label, icon: Icon }) => (
              <Link key={href} href={href} className="flex min-h-16 flex-col items-center justify-center gap-1 text-xs text-text-muted">
                <Icon size={20} aria-hidden="true" />
                <span>{label}</span>
              </Link>
            ))}
          </div>
        </nav>
      </div>
    </LocaleShell>
  );
}
