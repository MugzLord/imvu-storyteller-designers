import { randomBytes } from 'node:crypto';
import { cfg } from '../lib/env.js';
import { cookie } from '../lib/auth.js';

// Only send people back to a page on this site.
export const safeNext = (value) => typeof value === 'string' && /^\/(?!\/)[A-Za-z0-9/_\-.?=&%]*$/.test(value) ? value.slice(0, 200) : '/';

export function login(req) {
  const url = new URL(req.url);
  const state = randomBytes(16).toString('hex');
  const params = new URLSearchParams({
    client_id: cfg('DISCORD_CLIENT_ID'), redirect_uri: url.origin + '/api/callback',
    response_type: 'code', scope: 'identify guilds.members.read', state,
  });
  // After the first approval Discord skips its screen, so login is one tap.
  if (!url.searchParams.has('consent')) params.set('prompt', 'none');
  const headers = new Headers({ location: 'https://discord.com/oauth2/authorize?' + params, 'cache-control': 'no-store' });
  headers.append('set-cookie', cookie('dtod_state', state, 600));
  headers.append('set-cookie', cookie('hub_next', encodeURIComponent(safeNext(url.searchParams.get('next'))), 600));
  return new Response(null, { status: 302, headers });
}
