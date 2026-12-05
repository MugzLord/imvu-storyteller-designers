import { cookie } from '../lib/auth.js';
import { revokeSession, siteScope } from '../lib/discord.js';

export async function logout(req) {
  if (req.method !== 'POST' || req.headers.get('origin') !== new URL(req.url).origin) return new Response(null, { status: 403 });
  await revokeSession(req, siteScope(req));
  return new Response(null, {
    status: 302,
    headers: { location: '/', 'set-cookie': cookie('dtod_session', '', 0), 'cache-control': 'no-store', 'clear-site-data': '"cache"' },
  });
}
