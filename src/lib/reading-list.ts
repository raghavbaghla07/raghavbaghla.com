const key = 'rb.saved-writing.v1';
export type SavedArticle = { slug: string; title: string };

export function savedWriting(): SavedArticle[] {
  try {
    const items: unknown = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(items) ? items.filter(item =>
      item && typeof item.slug === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(item.slug) &&
      typeof item.title === 'string' && item.title.trim()).slice(0, 300) : [];
  } catch { return []; }
}

export function toggleSavedWriting(article: SavedArticle): boolean {
  const entries = savedWriting();
  const add = !entries.some(item => item.slug === article.slug);
  const next = entries.filter(item => item.slug !== article.slug);
  if (add) next.unshift(article);
  localStorage.setItem(key, JSON.stringify(next.slice(0, 300)));
  return add;
}
