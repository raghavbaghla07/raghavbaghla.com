import type { APIRoute } from 'astro';
import { searchSite } from '../../lib/site-search';

export const GET: APIRoute = async ({url}) => {
  const {entries} = await searchSite(url.searchParams.get('q') || '');
  return Response.json(entries.slice(0,5).map(({title,href,section}) => ({title,href,section})), {
    headers:{'Cache-Control':'private, no-store'},
  });
};
