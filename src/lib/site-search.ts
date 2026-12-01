import { directory, type DirectoryEntry } from './site-directory';
import { createPublicClient } from './supabase';
import { displayPostSummary, displayPostTitle } from './studio-content';

type PublicationIndex = {entries:DirectoryEntry[]; available:boolean};
let cached: {value:PublicationIndex; expires:number} | undefined;
let pending: Promise<PublicationIndex> | undefined;

async function publishedEntries(): Promise<PublicationIndex> {
  const client = createPublicClient();
  if (!client) return {entries:[], available:false};
  const entries: DirectoryEntry[] = [];
  const size = 250;
  const signal = AbortSignal.timeout(3500);
  for (let offset = 0; ; offset += size) {
    const {data,error} = await client.from('rb_posts')
      .select('slug,title,summary:article->>summary,tags:article->tags,collection:article->>collection')
      .order('published_at', {ascending:false}).order('id').range(offset, offset+size-1).abortSignal(signal);
    if (error) throw error;
    for (const post of data) {
      const tags = Array.isArray(post.tags) ? post.tags.filter((tag): tag is string => typeof tag === 'string') : [];
      const section = post.collection === 'learning' ? 'Raghav’s Notebook' : post.collection === 'products' ? 'Things I Use' : tags.includes('Books') ? 'The Bookshelf' : 'The Afterthoughts';
      entries.push({href:'/writing/' + encodeURIComponent(post.slug) + '/', title:displayPostTitle(post), section, summary:displayPostSummary(post.slug, post.summary), keywords:[post.title, ...tags].join(' ')});
    }
    if (data.length < size) break;
  }
  return {entries, available:true};
}

function publicationIndex() {
  if (cached && cached.expires > Date.now()) return Promise.resolve(cached.value);
  if (!pending) {
    pending = publishedEntries().catch(() => ({entries:[], available:false})).then(value => {
      cached = {value, expires:Date.now() + (value.available ? 60_000 : 10_000)};
      return value;
    }).finally(() => { pending = undefined; });
  }
  return pending;
}

const normalize = (text:string) => text.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export async function searchSite(query:string) {
  const terms = normalize(query.slice(0,100)).split(' ').filter(Boolean);
  if (!terms.length) return {entries:[], available:true};
  const published = await publicationIndex();
  const matches = [...published.entries,...directory].flatMap(entry => {
    const title = normalize(entry.title);
    const keywords = normalize([entry.section,entry.keywords || ''].join(' '));
    const summary = normalize(entry.summary);
    let score = 0;
    for (const term of terms) {
      if (title.includes(term)) score += 5;
      else if (keywords.includes(term)) score += 3;
      else if (summary.includes(term)) score++;
      else return [];
    }
    return [{entry, score}];
  });
  matches.sort((left,right) => right.score-left.score);
  return {entries:matches.map(match => match.entry), available:published.available};
}
