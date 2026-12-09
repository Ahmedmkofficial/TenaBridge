import type { Metadata } from 'next';
import { Inter, Noto_Sans_Ethiopic } from 'next/font/google';
import { cookies } from 'next/headers';
import { NextIntlClientProvider } from 'next-intl';
import './globals.css';

const inter = Inter({
  variable: '--font-inter',
  subsets: ['latin'],
});

const notoSansEthiopic = Noto_Sans_Ethiopic({
  variable: '--font-noto-sans-ethiopic',
  subsets: ['ethiopic'],
});

export const metadata: Metadata = {
  title: 'TenaBridge | Chronic Care, Connected',
  description:
    'An offline-first community pharmacy network and medication adherence platform for chronic care.',
  manifest: '/manifest.webmanifest',
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cookieStore = await cookies();
  const locale = cookieStore.get('locale')?.value === 'en' ? 'en' : 'am';
  const messages =
    locale === 'en'
      ? (await import('../../messages/en.json')).default
      : (await import('../../messages/am.json')).default;

  return (
    <html lang={locale} className={`${inter.variable} ${notoSansEthiopic.variable} h-full antialiased`}>
      <body className="min-h-full">
        <NextIntlClientProvider locale={locale} messages={messages}>
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
