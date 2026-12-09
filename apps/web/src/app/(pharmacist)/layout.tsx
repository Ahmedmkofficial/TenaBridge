'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Boxes, LogOut, ShieldCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/components/auth-provider';
import { BrandMark } from '@/components/brand-mark';
import { LocaleShell } from '@/components/locale-shell';
import { useToast } from '@/components/toast-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PageLoadingState } from '@/components/ui/states';
import { cn } from '@/lib/utils';

export default function PharmacistLayout({ children }: { children: ReactNode }) {
  const tNav = useTranslations('nav');
  const tCommon = useTranslations('common');
  const tAuth = useTranslations('auth');
  const tPharma = useTranslations('pharmacist');
  const pathname = usePathname();
  const router = useRouter();
  const { user, status, logoutUser } = useAuth();
  const { showToast } = useToast();
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/login');
    } else if (status === 'authenticated' && user?.role !== 'PHARMACIST') {
      router.replace('/patient');
    }
  }, [status, user, router]);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    await logoutUser();
    showToast(tAuth('logoutSuccess'), 'info');
    router.replace('/login');
  }

  if (status === 'loading' || status === 'unauthenticated' || user?.role !== 'PHARMACIST') {
    return (
      <LocaleShell headerStart={<BrandMark compact />}>
        <PageLoadingState label={tAuth('redirecting')} />
      </LocaleShell>
    );
  }

  const inventoryActive = pathname === '/pharmacist/inventory';

  return (
    <LocaleShell
      headerStart={
        <div className="flex items-center gap-3">
          <Link
            href="/pharmacist/inventory"
            className="rounded-xl focus-visible:outline-3 focus-visible:outline-ring"
          >
            <BrandMark compact />
          </Link>
          <Badge variant="secondary" className="hidden sm:inline-flex">
            {tNav('pharmacistPortal')}
          </Badge>
        </div>
      }
      headerEnd={
        <Button
          variant="ghost"
          size="sm"
          loading={loggingOut}
          onClick={() => void handleLogout()}
          className="md:hidden"
          aria-label={tCommon('logout')}
        >
          <LogOut size={16} aria-hidden="true" />
        </Button>
      }
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
      >
        {tCommon('skipToContent')}
      </a>

      <div className="mx-auto flex max-w-7xl flex-1 md:grid md:grid-cols-[250px_1fr]">
        <aside
          aria-label={tNav('pharmacistPortal')}
          className="hidden flex-col justify-between border-r border-border bg-surface p-4 md:flex"
        >
          <div className="space-y-6">
            <div className="rounded-2xl border border-border bg-surface-elevated p-3.5">
              <p className="text-sm font-bold text-foreground">
                {user.firstName} {user.lastName}
              </p>
              <div className="mt-2">
                <Badge variant="success">
                  <ShieldCheck size={13} aria-hidden="true" />
                  <span>{tPharma('verifiedBadge')}</span>
                </Badge>
              </div>
            </div>

            <nav className="space-y-1" aria-label={tNav('menu')}>
              <Link
                href="/pharmacist/inventory"
                aria-current={inventoryActive ? 'page' : undefined}
                className={cn(
                  'flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-semibold transition',
                  inventoryActive
                    ? 'bg-secondary text-secondary-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                <Boxes size={18} aria-hidden="true" />
                <span>{tNav('inventory')}</span>
              </Link>
            </nav>
          </div>

          <div className="border-t border-border pt-4">
            <Button
              variant="outline"
              size="sm"
              loading={loggingOut}
              onClick={() => void handleLogout()}
              className="w-full justify-start"
              data-testid="logout-button"
            >
              <LogOut size={16} aria-hidden="true" />
              <span>{loggingOut ? tCommon('loggingOut') : tCommon('logout')}</span>
            </Button>
          </div>
        </aside>

        <main id="main-content" className="min-w-0 flex-1">
          {children}
        </main>
      </div>
    </LocaleShell>
  );
}
