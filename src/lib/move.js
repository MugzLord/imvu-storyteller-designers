import { and, eq, sql } from '../vendor/drizzle.js';
import { activity, announcements, assignments, database, notifications, settings, users, vhDocs } from './db.js';
import { fileStore } from './files.js';
import { runtime } from './env.js';
import { requireCondition } from './policy.js';
import SEED from '../vh-seed.js';

// One-time copy of the Design Hub data from the old Netlify site. The owner runs it from /move.html.
// Each step is small so it stays inside Cloudflare's free limits.
const TABLES = { settings, users, assignments, activity, notifications, announcements };
const DATE_FIELDS = { activity: ['at'], notifications: ['at'], announcements: ['createdAt', 'updatedAt'] };
const kv = () => runtime().env.FILES;

const isoDate = (value) => {
  if (typeof value !== 'string' || !value) return value;
  let parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) parsed = Date.parse(value.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00'));
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : value;
};

async function source() {
  const saved = await kv().get('move/source', { type: 'json' });
  requireCondition(saved?.token, 400, 'Start the move first.');
  return saved;
}

async function pull(path, raw = false) {
  const { url, token } = await source();
  const response = await fetch(`${url}/api/export?token=${encodeURIComponent(token)}&${path}`, { signal: AbortSignal.timeout(20000) });
  requireCondition(response.ok, 502, `The old site answered ${response.status}. Check the move code.`);
  return raw ? response.arrayBuffer() : response.json();
}

export async function moveStep(body) {
  const db = database();
  if (body.step === 'begin') {
    const url = String(body.source || 'https://imvu-storyteller-designers.netlify.app').replace(/\/+$/, '');
    requireCondition(/^https:\/\/[a-z0-9.-]+$/.test(url), 400, 'Invalid old site address.');
    requireCondition(typeof body.token === 'string' && /^[A-Za-z0-9_-]{20,100}$/.test(body.token.trim()), 400, 'Paste the move code.');
    await kv().put('move/source', JSON.stringify({ url, token: body.token.trim() }));
    const config = await pull('config=1');
    await kv().put('config/imported', JSON.stringify(config));
    // People keep their login: only their Design Hub settings are copied over (below).
    for (const [name, table] of Object.entries(TABLES)) if (name !== 'users') await db.delete(table);
    return { tables: Object.keys(TABLES) };
  }
  if (body.step === 'table') {
    const name = body.name;
    requireCondition(TABLES[name], 400, 'Unknown table.');
    const { rows, next } = await pull(`table=${name}&offset=${Number(body.offset) || 0}`);
    const fixed = rows.map((row) => {
      const copy = { ...row };
      for (const field of DATE_FIELDS[name] || []) copy[field] = isoDate(copy[field]);
      return copy;
    });
    if (fixed.length) {
      const columns = Object.keys(fixed[0]).length;
      const size = Math.max(1, Math.floor(99 / columns));
      const statements = [];
      for (let at = 0; at < fixed.length; at += size) {
        const insert = db.insert(TABLES[name]).values(fixed.slice(at, at + size));
        statements.push(name === 'users'
          ? insert.onConflictDoUpdate({ target: [users.scope, users.id], set: { applicationRole: sql`excluded.application_role`,
            permissions: sql`excluded.permissions`, preferredName: sql`excluded.preferred_name`, preferences: sql`excluded.preferences` } })
          : insert.onConflictDoNothing());
      }
      await db.batch(statements);
    }
    return { count: fixed.length, next };
  }
  if (body.step === 'blobs') return { keys: await pull('blobs=1') };
  if (body.step === 'blob') {
    const key = String(body.key || '');
    requireCondition(/^original\/[0-9a-f]{24}\/[0-9a-f-]{36}$/.test(key), 400, 'Invalid image.');
    const data = await pull(`blob=${encodeURIComponent(key)}`, true);
    await fileStore('hub-artwork').set(key, data);
    return { ok: true, bytes: data.byteLength };
  }
  if (body.step === 'volunteers') {
    const photos = fileStore('vh-assets');
    for (const pic of SEED.pics) {
      const [existing] = await db.select().from(vhDocs).where(and(eq(vhDocs.collection, 'pics'), eq(vhDocs.id, pic.id)));
      if (existing) continue;
      const id = crypto.randomUUID();
      await photos.set(id, Uint8Array.from(atob(pic.photo), (c) => c.charCodeAt(0)), { metadata: { type: pic.type, owner: '' } });
      await db.insert(vhDocs).values({ collection: 'pics', id: pic.id, data: { ...pic.data, a: id, u: '' }, updated: Date.now() });
    }
    return { ok: true };
  }
  if (body.step === 'finish') {
    await kv().delete('move/source');
    return { ok: true };
  }
  requireCondition(false, 400, 'Unknown step.');
}
