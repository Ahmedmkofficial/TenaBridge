'use client';

import { useTranslations } from 'next-intl';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

export default function PatientSearchPlaceholder() {
  const t = useTranslations('patient');
  return (
    <main className="mx-auto max-w-lg px-4 py-8">
      <h1 className="mb-5 text-2xl font-bold">{t('searchTitle')}</h1>
      <Input aria-label={t('searchTitle')} placeholder={t('searchTitle')} />
      <Card className="mt-4">
        <button type="button" className="min-h-11 w-full rounded-xl border border-border text-text-muted" disabled>
          {t('reserveDisabled')}
        </button>
      </Card>
    </main>
  );
}
