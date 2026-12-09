import type { NextConfig } from 'next';
import { PHASE_PRODUCTION_BUILD, PHASE_PRODUCTION_SERVER } from 'next/constants';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

export default function nextConfig(phase: string): NextConfig {
  if (
    (phase === PHASE_PRODUCTION_BUILD || phase === PHASE_PRODUCTION_SERVER) &&
    process.env.NEXT_PUBLIC_MOCK_MODE === 'true'
  ) {
    throw new Error(
      'NEXT_PUBLIC_MOCK_MODE=true is not permitted for production builds or production servers.',
    );
  }

  return withNextIntl({
    cacheComponents: false,
    partialPrefetching: false,
    turbopack: {
      rules: {
        '*.css': {
          loaders: ['@tailwindcss/turbopack'],
          as: '*.css',
        },
      },
    },
  });
}
