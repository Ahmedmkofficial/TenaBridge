import { cookies } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';

export default getRequestConfig(async () => {
  const cookieStore = await cookies();
  const cookieLocale = cookieStore.get('locale')?.value;
  const locale = cookieLocale === 'am' ? 'am' : 'en';
  const messages =
    locale === 'am'
      ? (await import('../../messages/am.json')).default
      : (await import('../../messages/en.json')).default;

  return { locale, messages };
});
