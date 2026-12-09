import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'TenaBridge',
    short_name: 'TenaBridge',
    description: 'Community pharmacy stock search and chronic-care support.',
    start_url: '/',
    display: 'standalone',
    background_color: '#F7F8F6',
    theme_color: '#0F766E',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
    ],
  };
}
