'use client';

import { useEffect, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Home, Search, User } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/components/auth-provider';
import { BrandMark } from '@/components/brand-mark';
import { LocaleShell } from '@/components/locale-shell';
import { PageLoadingState } from '@/components/ui/states';
import { cn } from '@/lib/utils';

export default function PatientLayout({ children }: { children: ReactNode }) {
  const tNav = useTranslations('nav');
  const tCommon = useTranslations('common');
  const tAuth = useTranslations('auth');
  const pathname = usePathname();
  const router = useRouter();
  const { user, status } = useAuth();

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/login');
    } else if (status === 'authenticated' && user?.role === 'PHARMACIST') {
      router.replace('/pharmacist/inventory');
    }
  }, [status, user, router]);

  const items = [
    { href: '/patient', label: tNav('home'), icon: Home, exact: true },
    { href: '/patient/search', label: tNav('search'), icon: Search, exact: false },
    { href: '/patient/profile', label: tNav('profile'), icon: User, exact: false },
  ];

  const isActive = (href: string, exact: boolean) =>
    exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

  if (status === 'loading' || status === 'unauthenticated' || user?.role === 'PHARMACIST') {
    return (
      <LocaleShell headerStart={<BrandMark compact />}>
        <PageLoadingState label={tAuth('redirecting')} />
      </LocaleShell>
    );
  }

  return (
    <LocaleShell
      headerStart={
        <div className="flex items-center gap-6">
          <Link href="/patient" className="rounded-xl focus-visible:outline-3 focus-visible:outline-ring">
            <BrandMark compact />
          </Link>
          <nav className="hidden items-center gap-1 md:flex" aria-label={tNav('patientPortal')}>
            {items.map(({ href, label, icon: Icon, exact }) => {
              const active = isActive(href, exact);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'inline-flex min-h-11 items-center gap-2 rounded-xl px-3.5 text-sm font-semibold transition',
                    active
                      ? 'bg-secondary text-secondary-foreground'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  <Icon size={17} aria-hidden="true" />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>
        </div>
      }
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
      >
        {tCommon('skipToContent')}
      </a>

      <div id="main-content" className="pb-24 md:pb-10">
        {children}
      </div>

      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 px-2 backdrop-blur-sm md:hidden"
        aria-label={tNav('menu')}
      >
        <div className="mx-auto grid max-w-lg grid-cols-3 gap-1 py-1">
          {items.map(({ href, label, icon: Icon, exact }) => {
            const active = isActive(href, exact);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-xs font-semibold transition',
                  active
                    ? 'bg-secondary text-secondary-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                <Icon size={20} aria-hidden="true" />
                <span className="truncate">{label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </LocaleShell>
  );
}
