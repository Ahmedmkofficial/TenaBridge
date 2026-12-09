import { z } from 'zod';

/**
 * Supported UI and notification locales (Decision D-06).
 * Adding a language requires adding its JSON dictionary and extending this list.
 */
export const SUPPORTED_LOCALES = ['am', 'en'] as const;

export const DEFAULT_LOCALE = 'am' as const;

export const SupportedLocaleSchema = z.enum(SUPPORTED_LOCALES);
export type SupportedLocale = z.infer<typeof SupportedLocaleSchema>;

export const LOCALE_METADATA: Record<
  SupportedLocale,
  { code: SupportedLocale; nativeName: string; englishName: string }
> = {
  am: {
    code: 'am',
    nativeName: 'አማርኛ',
    englishName: 'Amharic',
  },
  en: {
    code: 'en',
    nativeName: 'English',
    englishName: 'English',
  },
};
