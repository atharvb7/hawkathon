// @ts-check
import { defineConfig } from 'astro/config';

// The live address of the Hawkathon site. Change it when the real domain is set up.
export default defineConfig({
  site: 'https://hawkathon.fridayy.site',
  // Vercel's Content-Security-Policy requires external scripts and stylesheets.
  build: { inlineStylesheets: 'never' },
  vite: { build: { assetsInlineLimit: 0 } },
});
