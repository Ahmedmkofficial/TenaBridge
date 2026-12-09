import type { Metadata } from 'next';
import { Inter, Noto_Sans_Ethiopic } from 'next/font/google';
import { cookies } from 'next/headers';
import { NextIntlClientProvider } from 'next-intl';
import { AuthProvider } from '@/components/auth-provider';
import { ThemeProvider, THEME_INIT_SCRIPT } from '@/components/theme-provider';
import { ToastProvider } from '@/components/toast-provider';
import './globals.css';

const inter = Inter({
  variable: '--font-inter',
  subsets: ['latin'],
  display: 'swap',
});

const notoSansEthiopic = Noto_Sans_Ethiopic({
  variable: '--font-noto-sans-ethiopic',
  subsets: ['ethiopic'],
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'TenaBridge | Trusted Medicine Availability & Pricing',
  description:
    'Community pharmacy network helping patients find medicines and compare verified pharmacy stock and prices.',
  manifest: '/manifest.webmanifest',
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cookieStore = await cookies();
  const locale = cookieStore.get('locale')?.value === 'am' ? 'am' : 'en';
  const messages =
    locale === 'am'
      ? (await import('../../messages/am.json')).default
      : (await import('../../messages/en.json')).default;

  return (
    <html
      lang={locale}
      suppressHydrationWarning
      className={`${inter.variable} ${notoSansEthiopic.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full bg-background text-foreground">
        <NextIntlClientProvider locale={locale} messages={messages}>
          <ThemeProvider>
            <AuthProvider>
              <ToastProvider>{children}</ToastProvider>
            </AuthProvider>
          </ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
