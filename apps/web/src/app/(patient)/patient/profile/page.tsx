'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';

export default function ProfilePage() {
  const t = useTranslations('common');
  return (
    <main className="mx-auto max-w-lg px-4 py-8">
      <Button
        variant="secondary"
        onClick={() => {
          window.localStorage.removeItem('accessToken');
          window.localStorage.removeItem('user');
          window.location.assign('/login');
        }}
      >
        {t('logout')}
      </Button>
    </main>
  );
}
