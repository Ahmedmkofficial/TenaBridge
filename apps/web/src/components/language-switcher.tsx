'use client';

import { useRouter } from 'next/navigation';

export function LanguageSwitcher() {
  const router = useRouter();

  function setLocale(locale: 'am' | 'en') {
    document.cookie = `locale=${locale}; path=/; max-age=31536000`;
    router.refresh();
  }

  return (
    <div className="flex items-center gap-1" aria-label="Language">
      <button type="button" className="min-h-11 rounded-lg px-3" onClick={() => setLocale('am')}>
        አማ
      </button>
      <button type="button" className="min-h-11 rounded-lg px-3" onClick={() => setLocale('en')}>
        EN
      </button>
    </div>
  );
}
