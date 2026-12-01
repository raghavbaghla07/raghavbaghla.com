export type PostImage = { path: string; alt: string };
import type { ArticleContent } from './article';
export type DraftInput = { title: string; body: string; images: PostImage[]; article?: ArticleContent | null };
export type Draft = DraftInput & { id: string; revision: number; created_at: string; updated_at: string };
export type PublishedPost = DraftInput & { id: string; slug: string; afterthoughts_issue?: number | null; published_at: string; updated_at: string; email_topic?: 'afterthoughts' | null };

export const firstAfterthoughtsSlug = 'the-afterthoughts-01-4d562e90-3987-4b0d-a54b-ca2e172bf6d2';

export function afterthoughtsIssue(post: PublishedPost): string | undefined {
  if (post.article?.collection) return undefined;
  const issue = post.afterthoughts_issue ?? (post.slug === firstAfterthoughtsSlug ? 1 : undefined);
  return issue === undefined ? undefined : String(issue).padStart(3, '0');
}

export function displayPostSummary(slug: string, summary?: string | null): string {
  return summary?.trim() || (slug === firstAfterthoughtsSlug
    ? "Why consistency matters more than following someone else's ideal study routine."
    : '');
}

export function displayPostTitle(post: Pick<PublishedPost, 'title' | 'slug'>): string {
  if (post.slug === firstAfterthoughtsSlug && post.title === 'The Afterthoughts - 01') {
    return 'Stop Forcing Yourself to Be a Morning Person.';
  }
  return post.title;
}

export function postCollectionLabel(collection: unknown): string {
  if (collection === 'products') return 'Things I Use';
  if (collection === 'learning') return 'Raghav’s Notebook';
  return 'The Afterthoughts';
}

export function validateDraft(value: DraftInput): string | null {
  if (!value.title.trim() && !value.body.trim() && !value.images.length) return 'Write something before saving.';
  if (Array.from(value.title).length > 160) return 'Keep the title within 160 characters.';
  if (Array.from(value.body).length > 100000) return 'Keep the article within 100,000 characters.';
  if (value.images.length > 20) return 'Choose up to twenty images.';
  if (value.article && new TextEncoder().encode(JSON.stringify(value.article)).length > 1000000) return 'This article has too much formatting. Keep the article document under 1 MB.';
  if (value.images.some(image => Array.from(image.alt).length > 300)) return 'Keep image descriptions within 300 characters.';
  return null;
}

export function validateImageFile(file: { type: string; size: number }): string | null {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return 'Choose a JPEG, PNG, or WebP image.';
  if (!file.size) return 'This image is empty.';
  if (file.size > 8 * 1024 * 1024) return 'Choose an image under 8 MB.';
  return null;
}

export function excerpt(body: string, limit = 180): string {
  const text = body.replace(/\s+/g, ' ').trim();
  return text.length > limit ? text.slice(0, limit - 1) + '…' : text;
}

export function readableError(error: unknown): string {
  const message = error && typeof error === 'object' && 'message' in error ? String(error.message) : 'Something went wrong. Please try again.';
  if (/conflict/i.test(message)) return 'This draft changed in another tab. Copy your current text, then reopen the saved draft.';
  if (/jwt|token.*expired|not authenticated/i.test(message)) return 'Your session expired. Copy your current text, then sign in again.';
  if (/not.*owner|permission|unauthorized|row.level security/i.test(message)) return 'Your account does not have permission for this action.';
  return message;
}
