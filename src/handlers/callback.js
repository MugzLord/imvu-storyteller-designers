import { cookie, readCookies, sign, SESSION_HOURS } from '../lib/auth.js';
import { createSession, exchangeCode, siteScope } from '../lib/discord.js';
import { HttpError } from '../lib/policy.js';
import { safeNext } from './login.js';

const esc = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const page = (msg) => new Response(
  `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>IMVU Volunteers Hub</title>
<body style="font:16px system-ui;background:#17121f;color:#f1ecf8;display:grid;place-items:center;min-height:100vh;margin:0;padding:20px;text-align:center">
<div><img src="/logo.png" alt="IMVU Volunteers" style="width:220px;filter:invert(1)"><h1 style="font-size:22px">Access not granted</h1><p>${esc(msg)}</p><p><a style="color:#c4b5fd" href="/">Back</a></p></div>`,
  { status: 403, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });

export async function callback(req) {
  const url = new URL(req.url);
  const cookies = readCookies(req);
  if (url.searchParams.get('error') === 'interaction_required' || url.searchParams.get('error') === 'consent_required') {
    // "prompt=none" needs one-time approval: ask Discord again with the approval screen.
    const again = new URL('/api/login', url.origin);
    again.searchParams.set('next', safeNext(decodeURIComponent(cookies.hub_next || '%2F')));
    again.searchParams.set('consent', '1');
    return Response.redirect(again.href, 302);
  }
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (!code || !state || !cookies.dtod_state || state !== cookies.dtod_state) return page('The login expired. Please try again.');
  let token;
  try {
    token = sign(await createSession(siteScope(req), await exchangeCode(code, url.origin)));
  } catch (error) {
    return page(error instanceof HttpError ? error.message : 'Sign-in is temporarily unavailable. Please try again.');
  }
  const next = safeNext(decodeURIComponent(cookies.hub_next || '%2F'));
  const headers = new Headers({ location: next, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' });
  headers.append('set-cookie', cookie('dtod_session', token, SESSION_HOURS * 3600));
  headers.append('set-cookie', cookie('dtod_state', '', 0));
  headers.append('set-cookie', cookie('hub_next', '', 0));
  return new Response(null, { status: 302, headers });
}
