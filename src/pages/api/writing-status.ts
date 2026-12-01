import type { APIRoute } from 'astro';
import { recentWriting } from '../../lib/recent-writing';

export const GET: APIRoute = async () => {
  const headers = { 'Cache-Control': 'no-store' };
  try {
    const posts = await recentWriting();
    return Response.json({ hasPosts: posts.length > 0, posts }, {
      headers: { ...headers, 'Vercel-CDN-Cache-Control': 'public, s-maxage=15' },
    });
  } catch {
    return Response.json({ hasPosts: false }, { status: 503, headers });
  }
};
