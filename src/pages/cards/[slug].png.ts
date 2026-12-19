import type { APIRoute } from 'astro';
import { createPublicClient } from '../../lib/supabase';
import { displayPostTitle, postCollectionLabel } from '../../lib/studio-content';
import { renderArticleCard } from '../../lib/article-card';

export const GET: APIRoute = async ({ params, url }) => {
  const requested = url.searchParams.get('format') || 'landscape';
  if (requested !== 'landscape' && requested !== 'square' && requested !== 'story') {
    return new Response('Unknown image format.', { status: 400 });
  }
  const client = createPublicClient();
  if (!client) return new Response('Card temporarily unavailable.', { status: 503 });
  const { data, error } = await client.from('rb_posts').select('title,slug,collection:article->>collection')
    .eq('slug', params.slug!).abortSignal(AbortSignal.timeout(4000)).maybeSingle();
  if (error) return new Response('Card temporarily unavailable.', { status: 503 });
  if (!data) return new Response('Article not found.', { status: 404 });
  let png;
  try {
    png = await renderArticleCard(displayPostTitle(data), postCollectionLabel(data.collection), requested);
  } catch (error) {
    console.error('Article card rendering failed', error);
    return new Response('Card temporarily unavailable.', { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  return new Response(new Uint8Array(png), { headers: {
    'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=60',
    'Vercel-CDN-Cache-Control': 'public, s-maxage=3600',
    'X-Robots-Tag': 'noindex',
  } });
};
