'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { cn } from '@/lib/utils';

export function LanguageSwitcher({
  onLocaleSelect,
  className,
}: {
  onLocaleSelect?: (locale: 'en' | 'am') => void;
  className?: string;
}) {
  const t = useTranslations('common');
  const locale = useLocale();
  const router = useRouter();

  function setLocale(nextLocale: 'en' | 'am') {
    document.cookie = `locale=${nextLocale}; path=/; max-age=31536000; SameSite=Lax`;
    onLocaleSelect?.(nextLocale);
    router.refresh();
  }

  return (
    <div
      role="group"
      aria-label={t('language')}
      className={cn(
        'inline-flex items-center rounded-xl border border-border bg-surface p-1',
        className,
      )}
    >
      <button
        type="button"
        data-testid="lang-en"
        onClick={() => setLocale('en')}
        aria-pressed={locale === 'en'}
        className={cn(
          'min-h-11 rounded-lg px-3 text-sm font-semibold transition',
          locale === 'en'
            ? 'bg-primary text-primary-foreground'
            : 'text-muted-foreground hover:text-foreground',
        )}
      >
        EN
      </button>
      <button
        type="button"
        data-testid="lang-am"
        onClick={() => setLocale('am')}
        aria-pressed={locale === 'am'}
        className={cn(
          'min-h-11 rounded-lg px-3 text-sm font-semibold transition',
          locale === 'am'
            ? 'bg-primary text-primary-foreground'
            : 'text-muted-foreground hover:text-foreground',
        )}
      >
        አማ
      </button>
    </div>
  );
}
