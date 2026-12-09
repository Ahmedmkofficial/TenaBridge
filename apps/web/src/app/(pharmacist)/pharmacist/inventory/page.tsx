'use client';

import { useTranslations } from 'next-intl';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

export default function PharmacistInventoryPage() {
  const t = useTranslations('pharmacist');
  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="mb-5 text-2xl font-bold">{t('inventoryTitle')}</h1>
      <Card>
        <Input aria-label={t('inventoryTitle')} placeholder={t('inventoryTitle')} />
        <p className="mt-4 text-sm text-text-muted">{t('approvedOnly')}</p>
      </Card>
    </div>
  );
}
