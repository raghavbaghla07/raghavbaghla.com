import { createPublicClient } from './supabase';
import type { PublishedPost } from './studio-content';

export async function collectionPosts(filter: 'Books' | 'Creatives' | 'products' | 'learning') {
  const unavailable = { posts: [] as PublishedPost[], unavailable: true };
  try {
    const client = createPublicClient();
    if (!client) return unavailable;
    const query = client.from('rb_posts').select('slug,title,body,article,published_at,images');
    if (filter === 'Books' || filter === 'Creatives') query.contains('article', { tags: [filter] });
    else query.eq('article->>collection', filter).limit(100);
    const { data, error } = await query.order('published_at', { ascending: false })
      .abortSignal(AbortSignal.timeout(3000));
    return error ? unavailable : { posts: data as PublishedPost[], unavailable: false };
  } catch {
    return unavailable;
  }
}
