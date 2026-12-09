import { useTranslations } from 'next-intl';

export function BrandMark({ compact = false }: { compact?: boolean }) {
  const t = useTranslations('common');

  return (
    <span className="inline-flex items-center gap-2.5">
      <span
        aria-hidden="true"
        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-xs"
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.4">
          <path d="M12 5v14M5 12h14" strokeLinecap="round" />
        </svg>
      </span>
      <span className="flex flex-col leading-tight">
        <span className="text-lg font-bold tracking-tight text-foreground">{t('appName')}</span>
        {!compact ? (
          <span className="hidden text-xs text-muted-foreground sm:inline">{t('tagline')}</span>
        ) : null}
      </span>
    </span>
  );
}
