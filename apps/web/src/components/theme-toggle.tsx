'use client';

import { Moon, Sun, Monitor } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useTheme, type ThemePreference } from '@/components/theme-provider';
import { cn } from '@/lib/utils';

export function ThemeToggle({ className }: { className?: string }) {
  const t = useTranslations('common');
  const { resolvedTheme, mounted, setTheme } = useTheme();

  const isDark = mounted && resolvedTheme === 'dark';
  const label = isDark ? t('switchToLight') : t('switchToDark');

  return (
    <button
      type="button"
      data-testid="theme-toggle"
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
      aria-label={label}
      aria-pressed={mounted ? isDark : undefined}
      title={label}
      className={cn(
        'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl border border-border bg-surface px-3 text-sm font-medium text-foreground transition hover:bg-muted',
        className,
      )}
    >
      {isDark ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
      <span className="hidden sm:inline">{isDark ? t('themeLight') : t('themeDark')}</span>
    </button>
  );
}

export function ThemeSelector() {
  const t = useTranslations('common');
  const { theme, mounted, setTheme } = useTheme();

  const options: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
    { value: 'light', label: t('themeLight'), icon: Sun },
    { value: 'dark', label: t('themeDark'), icon: Moon },
    { value: 'system', label: t('themeSystem'), icon: Monitor },
  ];

  return (
    <div role="group" aria-label={t('theme')} className="grid grid-cols-3 gap-2">
      {options.map(({ value, label, icon: Icon }) => {
        const active = mounted && theme === value;
        return (
          <button
            key={value}
            type="button"
            onClick={() => setTheme(value)}
            aria-pressed={active}
            className={cn(
              'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition',
              active
                ? 'border-primary bg-secondary text-secondary-foreground'
                : 'border-border bg-surface text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            <Icon size={16} aria-hidden="true" />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}
