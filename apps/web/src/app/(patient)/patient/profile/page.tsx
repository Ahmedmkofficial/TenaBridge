'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { LogOut, Mail, Phone, ShieldCheck, User } from 'lucide-react';
import { useAuth } from '@/components/auth-provider';
import { LanguageSwitcher } from '@/components/language-switcher';
import { ThemeSelector } from '@/components/theme-toggle';
import { useToast } from '@/components/toast-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { updateMyLocale } from '@/lib/api-client';

export default function PatientProfilePage() {
  const t = useTranslations('patient');
  const tCommon = useTranslations('common');
  const tAuth = useTranslations('auth');
  const router = useRouter();
  const { user, logoutUser } = useAuth();
  const { showToast } = useToast();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    await logoutUser();
    showToast(tAuth('logoutSuccess'), 'info');
    router.replace('/login');
  }

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <PageHeader title={t('profileTitle')} subtitle={t('profileSubtitle')} />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2">
              <User size={18} aria-hidden="true" />
              <span>{t('accountDetails')}</span>
            </CardTitle>
            <Badge variant="success">
              <ShieldCheck size={14} aria-hidden="true" />
              <span>{t('accountStatusActive')}</span>
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {tAuth('firstName')} &amp; {tAuth('lastName')}
              </dt>
              <dd className="mt-1 text-base font-semibold text-foreground">
                {user ? `${user.firstName} ${user.lastName}` : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t('rolePatient')}
              </dt>
              <dd className="mt-1 text-base font-medium text-foreground">
                {user?.role === 'PHARMACIST' ? t('rolePharmacist') : t('rolePatient')}
              </dd>
            </div>
            {user?.email ? (
              <div>
                <dt className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <Mail size={13} aria-hidden="true" />
                  <span>{tAuth('email')}</span>
                </dt>
                <dd className="mt-1 text-sm font-medium text-foreground">{user.email}</dd>
              </div>
            ) : null}
            {user?.phone ? (
              <div>
                <dt className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <Phone size={13} aria-hidden="true" />
                  <span>{tAuth('phone')}</span>
                </dt>
                <dd className="mt-1 text-sm font-medium tabular-nums text-foreground">{user.phone}</dd>
              </div>
            ) : null}
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('preferencesTitle')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-2">
            <p className="text-sm font-semibold text-foreground">{tCommon('language')}</p>
            <LanguageSwitcher onLocaleSelect={(loc) => void updateMyLocale(loc)} />
          </div>

          <div className="space-y-2">
            <p className="text-sm font-semibold text-foreground">{tCommon('theme')}</p>
            <ThemeSelector />
          </div>
        </CardContent>
      </Card>

      <Card className="border-border">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-muted-foreground">{t('profileSubtitle')}</p>
          <Button
            variant="destructive"
            loading={loggingOut}
            onClick={() => void handleLogout()}
            data-testid="logout-button"
          >
            <LogOut size={16} aria-hidden="true" />
            <span>{loggingOut ? tCommon('loggingOut') : tCommon('logout')}</span>
          </Button>
        </div>
      </Card>
    </main>
  );
}
