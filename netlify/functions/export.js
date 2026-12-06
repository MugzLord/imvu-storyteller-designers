// TEMPORARY: lets the new Cloudflare site copy the Design Hub data once. Remove after the move.
import { createHmac } from 'node:crypto';
import { getStore } from '@netlify/blobs';
import { asc } from 'drizzle-orm';
import { json } from '../lib/auth.js';
import { signedIn, siteScope } from '../lib/discord.js';
import { activity, announcements, assignments, database, notifications, settings, users } from '../lib/db.js';

const TABLES = { settings, users, assignments, activity, notifications, announcements };
const KEYS = { settings: [settings.scope], users: [users.scope, users.id], assignments: [assignments.scope, assignments.id],
  activity: [activity.id], notifications: [notifications.id], announcements: [announcements.scope, announcements.id] };
const day = (offset = 0) => new Date(Date.now() - offset * 86400e3).toISOString().slice(0, 10);
const token = (d) => createHmac('sha256', process.env.SESSION_SECRET).update('hub/export/' + d).digest('base64url');
// MOVE_CODE: a one-time code the owner sets in Netlify's environment variables (no old-site login needed).
const moveCode = () => (process.env.MOVE_CODE || '').trim();
const valid = (t) => typeof t === 'string' && ((moveCode().length >= 20 && t === moveCode()) || t === token(day()) || t === token(day(1)));

export default async (req, context) => {
  const url = new URL(req.url);
  const t = url.searchParams.get('token');
  if (!t) {
    try {
      const user = await signedIn(req, siteScope(req, context));
      if (!user.owner) return json({ error: 'Owner only.' }, 403);
    } catch {
      return new Response(null, { status: 302, headers: { location: '/api/login' } });
    }
    return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Move code</title>
<body style="font:16px system-ui;padding:24px;max-width:640px;margin:auto"><h1>Your move code</h1><p>Copy this code and paste it in the new IMVU Volunteers Hub when it asks. It works until tomorrow.</p>
<textarea readonly style="width:100%;height:70px;font:15px monospace" onclick="this.select()">${token(day())}</textarea></body>`,
      { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
  }
  if (!valid(t)) return json({ error: 'Invalid code.' }, 403);
  const store = getStore({ name: 'hub-artwork', consistency: 'strong' });
  if (url.searchParams.has('config')) {
    const pick = ['DISCORD_ROLE_IDS', 'ADMIN_DISCORD_IDS', 'ALLOWED_DISCORD_USER_IDS', 'REVIEWER_DISCORD_IDS', 'VIEWER_DISCORD_IDS', 'DISCORD_GUILD_ID'];
    return json(Object.fromEntries(pick.map((name) => [name, process.env[name] || ''])));
  }
  if (url.searchParams.has('blobs')) {
    const { blobs } = await store.list({ prefix: 'original/' });
    return json(blobs.map((blob) => blob.key));
  }
  if (url.searchParams.has('blob')) {
    const key = url.searchParams.get('blob');
    if (!key.startsWith('original/')) return json({ error: 'Not found.' }, 404);
    const data = await store.get(key, { type: 'arrayBuffer' });
    return data ? new Response(data, { headers: { 'content-type': 'application/octet-stream' } }) : json({ error: 'Not found.' }, 404);
  }
  const name = url.searchParams.get('table');
  if (!TABLES[name]) return json({ tables: Object.keys(TABLES) });
  const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0);
  const rows = await database().select().from(TABLES[name]).orderBy(...KEYS[name].map((key) => asc(key))).limit(200).offset(offset);
  return json({ rows, next: rows.length === 200 ? offset + 200 : null });
};

export const config = { path: '/api/export' };
