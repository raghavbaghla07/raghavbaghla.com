import type { APIRoute } from 'astro';
import { createPublicClient } from '../lib/supabase';
import { displayPostSummary, displayPostTitle, excerpt, postCollectionLabel } from '../lib/studio-content';
import { xmlText } from '../lib/xml-text';

export const GET: APIRoute = async ({ site }) => {
  const client = createPublicClient();
  const unavailable = () => new Response('Feed temporarily unavailable.', {
    status: 503, headers: { 'Retry-After': '120', 'Cache-Control': 'no-store' },
  });
  if (!client) return unavailable();
  const { data, error } = await client.from('rb_posts')
    .select('slug,title,published_at,body,summary:article->>summary,collection:article->>collection')
    .order('published_at', { ascending: false }).order('id', { ascending: false })
    .limit(30).abortSignal(AbortSignal.timeout(4000));
  if (error) return unavailable();
  const archive = new URL('/writing/', site).href;
  const items = data.map(post => {
    const url = xmlText(new URL(`/writing/${encodeURIComponent(post.slug)}/`, site).href);
    return `<item><title>${xmlText(displayPostTitle(post))}</title><link>${url}</link><guid>${url}</guid><category>${xmlText(postCollectionLabel(post.collection))}</category><pubDate>${new Date(post.published_at).toUTCString()}</pubDate><description>${xmlText(displayPostSummary(post.slug, post.summary) || excerpt(post.body))}</description></item>`;
  });
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
<title>Raghav Baghla · Writing</title><link>${archive}</link><description>Essays and notes from Raghav Baghla.</description><language>en</language>
<atom:link href="${new URL('/feed.xml', site).href}" rel="self" type="application/rss+xml"/>
${items.join('\n')}
</channel></rss>`;
  return new Response(xml, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8', 'Cache-Control': 'public, max-age=60' } });
};
