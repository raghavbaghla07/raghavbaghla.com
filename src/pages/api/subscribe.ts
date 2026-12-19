import { getSecret } from 'astro:env/server';
import type { APIRoute } from 'astro';
import { optedOut } from '../../lib/readership';
import { validSubscriptionToken } from '../../lib/email-subscriptions';
import { createHash } from 'node:crypto';
import { emailConfigured, privateResponseHeaders, sendFollowWelcome, subscriptionClient } from '../../lib/email-subscriptions';

const emailPattern = /^[a-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i;

export const POST: APIRoute = async ({ request, url, site }) => {
  const respond = (status: string) => Response.redirect(new URL('/subscription/?status=' + status, url), 303);
  if (request.headers.get('origin') !== url.origin) return new Response(null, { status: 403, headers: privateResponseHeaders });
  if (!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded') ||
      Number(request.headers.get('content-length')) > 2048) return respond('invalid');

  const client = subscriptionClient();
  if (!emailConfigured() || !client || !site) return respond('unavailable');
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, 'utf8') > 2048) return respond('invalid');
    const fields = new URLSearchParams(raw);
    const topic = fields.get('topic');
    if (topic !== null && topic !== 'afterthoughts') return respond('invalid');
    const email = String(fields.get('email') ?? '').trim().toLowerCase();
    if (email.length > 254 || email.split('@')[0].length > 64 || !emailPattern.test(email)) return respond('invalid');

    const ip = request.headers.get('x-vercel-forwarded-for')?.split(',', 1)[0].trim() || 'local';
    const sender = createHash('sha256').update(getSecret('CRON_SECRET') + ':' + ip).digest('hex');
    const visit = fields.get('visit'), visitor = fields.get('visitor');
    const attribute = !optedOut(request.headers) && validSubscriptionToken(visit) && validSubscriptionToken(visitor);
    const { data, error } = await client.rpc('rb_follow_afterthoughts_with_welcome', { p_email: email, p_sender: sender,
      p_visit: attribute ? visit : null, p_visitor: attribute ? visitor : null })
      .single<{ active: boolean; welcome_token: string | null }>();
    if (error) throw error;
    if (!data.active) return respond('limited');
    if (data.welcome_token) {
      try {
        await sendFollowWelcome(site, email, data.welcome_token);
        const sent = await client.rpc('rb_record_welcome_sent', { p_token: data.welcome_token });
        if (sent.error) throw sent.error;
        return respond('subscribed-welcome');
      } catch {
        console.error('Afterthoughts welcome email failed');
      }
    }
    return respond('subscribed');
  } catch {
    console.error('Afterthoughts follow request failed');
    return respond('unavailable');
  }
};
