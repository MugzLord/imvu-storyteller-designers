import { randomUUID } from 'node:crypto';
import { runtime } from './env.js';
import { HttpError, imvuNames, requireCondition } from './policy.js';

// Activity log (logins and page views) for the owner, and IMVU usernames for members who are not on the list yet.
// Uses plain D1 queries; the vh_log table is created by the automatic migration.
const d1 = () => runtime().env.DB;
const KEEP_MS = 90 * 24 * 3600e3;
const PAGE = /^[a-z0-9:_-]{1,40}$/;
const IMVU_NAME = /^[A-Za-z0-9_-]{2,30}$/;
const pkey = (name) => String(name || '').toLowerCase().replace(/[^a-z0-9_-]/g, '');

export async function logEvent(user, kind, page = '') {
  if (!user?.id) return;
  try {
    await d1().prepare('INSERT INTO vh_log (id, at, user_id, name, kind, page) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(randomUUID(), Date.now(), String(user.id), String(user.name || '').slice(0, 60), kind, String(page).slice(0, 40)).run();
    if (Math.random() < 0.02) await d1().prepare('DELETE FROM vh_log WHERE at < ?').bind(Date.now() - KEEP_MS).run();
  } catch (error) {
    console.error('Activity log failed', error?.message || error);
  }
}

export async function logPageView(user, page) {
  requireCondition(typeof page === 'string' && PAGE.test(page), 400, 'Invalid page.');
  await logEvent(user, 'view', page);
}

export async function activity(user, days = 30) {
  requireCondition(user?.owner, 403, 'Only the owner can see the activity log.');
  const since = Date.now() - Math.min(Math.max(Number(days) || 30, 1), 90) * 24 * 3600e3;
  const { results } = await d1().prepare('SELECT at, user_id AS id, name, kind, page FROM vh_log WHERE at >= ? ORDER BY at DESC LIMIT 1500').bind(since).all();
  return { since, rows: results || [] };
}

// Members who log in with a volunteer role but are not on the list choose their IMVU username once.
async function memberDoc(id) {
  const row = await d1().prepare("SELECT data FROM vh_docs WHERE collection = 'members' AND id = ?").bind(String(id)).first();
  if (!row) return null;
  try { return typeof row.data === 'string' ? JSON.parse(row.data) : row.data; } catch { return null; }
}

export async function withMember(user) {
  if (!user || imvuNames().has(user.id)) return user;
  const member = await memberDoc(user.id).catch(() => null);
  if (member?.imvu) return { ...user, name: member.imvu, imvu: member.imvu };
  return { ...user, needsName: true };
}

// On login, people who are not on the list get a member card straight away (Discord name for now).
export async function ensureMember(user) {
  if (!user?.id || imvuNames().has(user.id)) return;
  try {
    if (await memberDoc(user.id)) return;
    const roles = user.roles || {};
    const data = { imvu: '', dn: String(user.name || '').slice(0, 60), roles: Object.keys(roles).filter((key) => roles[key]), t: Date.now(), uid: String(user.id) };
    await d1().prepare('INSERT OR IGNORE INTO vh_docs (collection, id, data, updated) VALUES (?, ?, ?, ?)').bind('members', String(user.id), JSON.stringify(data), Date.now()).run();
    await logEvent(user, 'joined');
  } catch (error) {
    console.error('Member card failed', error?.message || error);
  }
}

export async function claimName(user, body) {
  const imvu = String(body?.imvu || '').trim().replace(/^@/, '');
  requireCondition(IMVU_NAME.test(imvu), 400, 'Use your IMVU username: 2–30 letters, numbers, _ or -.');
  requireCondition(!imvuNames().has(user.id), 403, 'Your IMVU username is already set by the admin.');
  const existing = await memberDoc(user.id);
  requireCondition(!existing?.imvu, 403, 'Your IMVU username is already set. Ask the admin to change it.');
  const taken = [...imvuNames().entries()].some(([id, name]) => id !== user.id && pkey(name) === pkey(imvu));
  const { results } = await d1().prepare("SELECT id, data FROM vh_docs WHERE collection = 'members'").all();
  const claimed = (results || []).some((row) => {
    if (row.id === String(user.id)) return false;
    try { return pkey(JSON.parse(row.data).imvu) === pkey(imvu); } catch { return false; }
  });
  if (taken || claimed) throw new HttpError(409, 'That IMVU username is already linked to someone else. Ask the admin if it’s yours.');
  const roles = user.roles || {};
  const data = { imvu, link: `https://www.imvu.com/next/av/${encodeURIComponent(imvu)}/`, dn: existing?.dn || String(user.name || '').slice(0, 60),
    roles: Object.keys(roles).filter((key) => roles[key]), t: existing?.t || Date.now(), done: Date.now(), uid: String(user.id) };
  await d1().prepare('INSERT INTO vh_docs (collection, id, data, updated) VALUES (?, ?, ?, ?) ON CONFLICT (collection, id) DO UPDATE SET data = excluded.data, updated = excluded.updated')
    .bind('members', String(user.id), JSON.stringify(data), Date.now()).run();
  await logEvent({ id: user.id, name: imvu }, 'profile');
  return data;
}
