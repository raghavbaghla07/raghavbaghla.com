import type { APIRoute } from 'astro';
import { searchSite } from '../../lib/site-search';

export const GET: APIRoute = async ({url}) => {
  const {entries,available} = await searchSite(url.searchParams.get('q') || '');
  if (!available) return Response.json([], {status:503, headers:{'Cache-Control':'no-store'}});
  return Response.json(entries.slice(0,5).map(({title,href,section}) => ({title,href,section})), {
    headers:{'Cache-Control':'private, no-store'},
  });
};
