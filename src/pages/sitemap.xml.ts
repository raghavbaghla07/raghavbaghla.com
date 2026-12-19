import type { APIRoute } from 'astro';
import { createPublicClient } from '../lib/supabase';
import { directory } from '../lib/site-directory';

const pages = ['/', '/explore/', ...directory.map(entry => entry.href)];

export const GET: APIRoute = async ({ site }) => {
  const paths = [...pages];
  const client = createPublicClient();
  const unavailable = () => new Response('Sitemap temporarily unavailable.', { status: 503, headers: { 'Retry-After': '300' } });
  if (!client) return unavailable();
  const pageSize = 500;
  try {
    const signal = AbortSignal.timeout(4000);
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await client.from('rb_posts').select('slug')
        .order('id').range(offset, offset + pageSize - 1).abortSignal(signal);
      if (error) throw error;
      for (const { slug } of data) paths.push(`/writing/${encodeURIComponent(slug)}/`);
      if (data.length < pageSize) break;
    }
  } catch {
    return unavailable();
  }
  const urls = [...new Set(paths)].map(path => `  <url><loc>${new URL(path, site).href.replaceAll('&', '&amp;')}</loc></url>`);
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
  ].join('\n');
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' } });
};
