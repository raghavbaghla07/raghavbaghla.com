import { defineConfig } from 'astro/config';
import vercel from '@astrojs/vercel';

export default defineConfig({
  devToolbar: { enabled: false },
  site: 'https://raghavbaghla.com',
  output: 'server',
  adapter: vercel({
    maxDuration: 60,
    includeFiles: [
      'node_modules/@fontsource/montserrat/package.json',
      'node_modules/@fontsource/montserrat/files/montserrat-latin-400-normal.woff',
    ],
  }),
  vite: {
    define: {
      'import.meta.env.NEXT_PUBLIC_SUPABASE_URL': JSON.stringify(process.env.NEXT_PUBLIC_SUPABASE_URL || ''),
      'import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || ''),
    },
  },
});
