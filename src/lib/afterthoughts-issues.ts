import type { SupabaseClient } from '@supabase/supabase-js';
import type { PublishedPost } from './studio-content';
import { firstAfterthoughtsSlug } from './studio-content';

// Both callers supply newest-first posts, ordered by published_at and then id.
export async function afterthoughtsIssues(client: SupabaseClient, posts: PublishedPost[]) {
  const issues = new Map<string, string>();
  const essays = posts.filter(post => !post.article?.collection && post.slug !== firstAfterthoughtsSlug);
  if (posts.some(post => post.slug === firstAfterthoughtsSlug)) issues.set(firstAfterthoughtsSlug, '001');
  const oldest = essays.at(-1);
  if (!oldest) return issues;

  const { count, error } = await client.from('rb_posts').select('id', { count:'exact', head:true })
    .is('article->>collection', null).neq('slug', firstAfterthoughtsSlug)
    .or(`published_at.lt.${oldest.published_at},and(published_at.eq.${oldest.published_at},id.lt.${oldest.id})`)
    .abortSignal(AbortSignal.timeout(2500));
  if (error || count === null) return issues;
  let number = count + 2;
  for (const post of essays.reverse()) issues.set(post.slug, String(number++).padStart(3, '0'));
  return issues;
}
