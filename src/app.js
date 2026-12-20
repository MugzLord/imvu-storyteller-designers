import { json } from './lib/auth.js';
import { migrate } from './lib/db.js';
import { cfg, setRuntime } from './lib/env.js';
import { session, siteScope, volunteerIn } from './lib/discord.js';
import { HttpError, list, requireCondition, volunteer } from './lib/policy.js';
import { myDesign, vhDeleteAsset, vhPhoto, vhState, vhUpload, vhWrite } from './lib/vh.js';
import { activity, claimName, logPageView, withMember } from './lib/vhlog.js';
import { designData } from './handlers/data.js';
import { login } from './handlers/login.js';
import { callback } from './handlers/callback.js';
import { logout } from './handlers/logout.js';
import { hourlyTasks } from './handlers/reminders.js';
import { moveStep } from './lib/move.js';

let secret;
// The cookie-signing secret is created once and kept in KV, so nobody has to make one by hand.
async function sessionSecret(env) {
  if (secret) return secret;
  if (env.SESSION_SECRET && env.SESSION_SECRET.length >= 16) return (secret = env.SESSION_SECRET);
  let value = await env.FILES.get('secret/session');
  if (!value) {
    value = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
    await env.FILES.put('secret/session', value);
    value = (await env.FILES.get('secret/session')) || value;
  }
  return (secret = value);
}

// Reminders, push alerts and clean-up run at most once an hour: from the hourly helper, or when someone uses the site.
let lastCheck = 0;
async function maybeHourly(env, force) {
  if (!force && Date.now() - lastCheck < 5 * 60_000) return false;
  lastCheck = Date.now();
  const last = Number(await env.FILES.get('state/hourly')) || 0;
  if (Date.now() - last < 55 * 60_000) return false;
  await env.FILES.put('state/hourly', String(Date.now()));
  return hourlyTasks();
}

const sameOrigin = (req) => req.headers.get('origin') === new URL(req.url).origin;

// While the hub is closed, only the owner gets past login.
async function lockCheck(req) {
  try {
    const record = await session(req, siteScope(req));
    return { owner: !!record && list(cfg('VH_OWNER_IDS')).includes(record.id), signedIn: !!record };
  } catch (_) {
    return { owner: false, signedIn: false };
  }
}

async function route(req, env, ctx) {
  const url = new URL(req.url);
  const path = url.pathname;
  if (path === '/api/login') return login(req);
  if (path === '/api/callback') return callback(req);
  if (path === '/api/logout') return logout(req);
  if (path === '/api/cron') {
    const ran = await maybeHourly(env, true);
    return json({ ok: true, ran });
  }
  ctx.waitUntil?.(maybeHourly(env, false).catch(() => {}));
  if (cfg('HUB_LOCKED') !== 'off') {
    const lock = await lockCheck(req);
    if (!lock.owner) return json({ error: 'Not available for you. Don’t be nosey.', locked: true, signedIn: lock.signedIn }, 423);
  }
  if (path === '/api/data' || path === '/api/image') return designData(req);

  try {
    const scope = siteScope(req);
    if (path === '/api/me') {
      const record = await session(req, scope);
      const user = volunteer(record);
      requireCondition(user, 403, 'Your Discord account does not have access to this hub.');
      return json(await withMember(user));
    }
    if (path === '/api/my-design') return json(await myDesign(scope, await session(req, scope)));
    if (path.startsWith('/_blob/')) {
      await volunteerIn(req, scope);
      return await vhPhoto(path.slice('/_blob/'.length));
    }
    if (path === '/api/vh/activity') {
      return json(await activity(await volunteerIn(req, scope), url.searchParams.get('days')));
    }
    if (path === '/api/vh/state') {
      return json(await vhState(await volunteerIn(req, scope)));
    }
    if (path.startsWith('/api/vh/')) {
      requireCondition(req.method === 'POST', 405, 'Method not allowed.');
      requireCondition(sameOrigin(req), 403, 'Only requests from this site are accepted.');
      const user = await volunteerIn(req, scope);
      requireCondition(!user.guest || path === '/api/vh/seen', 403, 'This account is view-only.');
      if (path === '/api/vh/asset') return json({ id: await vhUpload(req, user) });
      const body = await req.json().catch(() => null);
      requireCondition(body && typeof body === 'object', 400, 'Invalid request.');
      if (path === '/api/vh/asset-delete') { await vhDeleteAsset(user, body.id); return json({ ok: true }); }
      if (path === '/api/vh/doc') { await vhWrite(user, body); return json({ ok: true }); }
      if (path === '/api/vh/seen') { await logPageView(user, body.page); return json({ ok: true }); }
      if (path === '/api/vh/claim') { return json(await claimName(user, body)); }
      if (path === '/api/vh/move') {
        requireCondition(user.owner, 403, 'Only the owner can move the data.');
        const result = await moveStep(body);
        imported = null;
        return json(result);
      }
    }
    return json({ error: 'Not found.' }, 404);
  } catch (error) {
    if (error instanceof HttpError) return json({ error: error.message }, error.status);
    console.error('Hub request failed', error?.message || error);
    return json({ error: 'The hub is temporarily unavailable. Please try again.' }, 503);
  }
}

let imported = null, importedAt = 0;
// Settings copied from the old Netlify site (who is a designer, reviewer, admin…), kept in KV.
async function importedConfig(env) {
  if (imported && Date.now() - importedAt < 5 * 60_000) return imported;
  imported = (await env.FILES.get('config/imported', { type: 'json' })) || {};
  importedAt = Date.now();
  return imported;
}

export async function handle(req, env, ctx = {}) {
  requireSetup(env);
  setRuntime({ env, secret: await sessionSecret(env), imported: await importedConfig(env) });
  await migrate();
  return route(req, env, ctx);
}

function requireSetup(env) {
  if (!env.DB || !env.FILES) throw new Error('The DB (D1) and FILES (KV) bindings are missing in Cloudflare.');
}
