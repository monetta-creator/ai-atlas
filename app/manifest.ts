import type { MetadataRoute } from 'next';
import { BRAND_NAME, ONE_LINER } from '@/lib/brand';

// Installable web app: opens straight into the chat (the home page since 2026-12-06). Colors are the light
// ground in app/styles/tokens.css (--bg #FFFFFF since the Native redesign). The icons
// are the header's Brand mark, white on the accent, full-bleed and opaque (the
// platform rounds the corners). No service worker and no push yet.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: BRAND_NAME,
    short_name: BRAND_NAME,
    description: ONE_LINER,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#FFFFFF',
    theme_color: '#FFFFFF',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    ],
  };
}
