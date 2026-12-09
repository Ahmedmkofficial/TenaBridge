import type { ReactNode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import enMessages from '../messages/en.json';
import amMessages from '../messages/am.json';

export function IntlTestWrapper({
  locale = 'en',
  children,
}: {
  locale?: 'en' | 'am';
  children: ReactNode;
}) {
  const messages = locale === 'am' ? amMessages : enMessages;
  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      {children}
    </NextIntlClientProvider>
  );
}
