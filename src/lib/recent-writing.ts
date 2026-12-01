import { createPublicClient } from './supabase';
import { displayPostSummary, displayPostTitle, excerpt } from './studio-content';

export async function recentWriting() {
  const client = createPublicClient();
  if (!client) return [];

  const { data, error } = await client.from('rb_posts')
    .select('slug,title,body,published_at,summary:article->>summary')
    .order('published_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(3)
    .abortSignal(AbortSignal.timeout(3000));
  if (error) throw new Error('Recent writing is unavailable.');

  return data.map(post => ({
    href: `/writing/${encodeURIComponent(post.slug)}/`,
    title: displayPostTitle({ slug: post.slug, title: post.title }),
    summary: excerpt(displayPostSummary(post.slug, post.summary) || post.body, 120),
    publishedAt: String(post.published_at),
  }));
}
