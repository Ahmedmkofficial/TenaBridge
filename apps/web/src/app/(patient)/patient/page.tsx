'use client';

import { useTranslations } from 'next-intl';
import { Card } from '@/components/ui/card';

export default function PatientHomePage() {
  const t = useTranslations('patient');
  return (
    <main className="mx-auto max-w-lg px-4 py-8">
      <h1 className="mb-5 text-2xl font-bold">{t('welcome')}</h1>
      <Card>
        <p className="text-text-muted">{t('searchTitle')}</p>
      </Card>
    </main>
  );
}
