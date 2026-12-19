// @ts-check
import { defineConfig } from 'astro/config';

// The live address of the Hawkathon site. Change it when the real domain is set up.
export default defineConfig({
  site: 'https://hawkathon.fridayy.site',
  // Never inline CSS into the page: the Content-Security-Policy in vercel.json only allows
  // stylesheets served from this site.
  build: { inlineStylesheets: 'never' },
});
