// @ts-check
import { defineConfig } from 'astro/config';
import { INSTALL } from './src/config/install.ts';

export default defineConfig({
  site: 'https://bleib.dev',
  output: 'static',
  trailingSlash: 'always',
  vite: { define: { 'import.meta.env.BLEIB_SITE_LAUNCHED': JSON.stringify(INSTALL.launched) } },
  build: { format: 'directory', inlineStylesheets: 'auto' },
  image: { responsiveStyles: false },
});
