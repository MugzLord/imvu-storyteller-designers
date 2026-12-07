import { randomUUID } from 'node:crypto';
import { and, count, eq } from '../vendor/drizzle.js';
import { assignments, database, notifications, users, vhDocs } from './db.js';
import { fileStore } from './files.js';
import { access, AWAITING_SECOND, can, displayName, HttpError, requireCondition } from './policy.js';

// Volunteer Hub data: the same collections the claude.ai version used, now stored in Cloudflare D1.
// Everyone who can log in can read them. Who can write is checked here, on the server.
const COLLECTIONS = ['pics', 'parties', 'appr', 'reqs', 'edits', 'edone', 'ann', 'msgs', 'members'];
// Request history can only be removed by the owner. Messages to the coordinators are private to admins and their sender.
const OWNER_REMOVE = new Set(['reqs', 'appr', 'edits', 'edone', 'members']);
const ADMIN_ONLY = new Set(['parties', 'appr', 'edone', 'ann']);
const pkey = (name) => String(name || '').toLowerCase().replace(/[^a-z0-9_-]/g, '');
const validId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,160}$/.test(id);
const photos = () => fileStore('vh-assets');
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export async function vhState(user) {
  const rows = await database().select().from(vhDocs);
  const out = Object.fromEntries(COLLECTIONS.map((name) => [name, []]));
  for (const row of rows) {
    if (!out[row.collection]) continue;
    if (row.collection === 'msgs' && row.data?.uid !== user?.id) {
      // Messages to the Hub administrator are for the owner only; messages to Toci or Jurye are for the admins.
      if (row.data?.to === 'admin' ? !user?.owner : !user?.admin) continue;
    }
    out[row.collection].push({ id: row.id, data: row.data });
  }
  return out;
}

function mayWrite(user, collection, id) {
  if (collection === 'members') return !!user.owner;
  if (user.admin) return true;
  if (ADMIN_ONLY.has(collection)) return false;
  const me = pkey(user.name);
  if (!me) return false;
  if (collection === 'pics') return id === me;
  if (collection === 'reqs') return id.endsWith('__' + me);
  if (collection === 'edits') return id.includes('__' + me + '__');
  if (collection === 'msgs') return id.endsWith('__' + me);
  return false;
}

export async function vhWrite(user, body) {
  const { collection, id, data, remove } = body;
  requireCondition(COLLECTIONS.includes(collection) && validId(id), 400, 'Invalid document.');
  if (remove === true) {
    if (OWNER_REMOVE.has(collection)) requireCondition(user.owner, 403, 'Only the owner can remove requests.');
    else requireCondition(user.admin || (collection === 'pics' && mayWrite(user, collection, id)), 403, 'Only Toci and Jurye can do that.');
    await database().delete(vhDocs).where(and(eq(vhDocs.collection, collection), eq(vhDocs.id, id)));
    return;
  }
  requireCondition(mayWrite(user, collection, id), 403, collection === 'pics' ? 'You can only edit your own profile.' : 'Only Toci and Jurye can do that.');
  requireCondition(data && typeof data === 'object' && !Array.isArray(data), 400, 'Invalid document.');
  const value = { ...data };
  if (collection === 'pics') value.u = user.id;
  if (collection === 'reqs' || collection === 'edits') value.uid = user.id;
  if (collection === 'msgs') {
    const existing = await database().select().from(vhDocs).where(and(eq(vhDocs.collection, 'msgs'), eq(vhDocs.id, id)));
    if (existing[0]) {
      requireCondition(user.admin, 403, 'That message was already sent.');
      Object.assign(value, existing[0].data, { done: value.done ? 1 : 0 });
    } else {
      requireCondition(typeof value.x === 'string' && value.x.trim() && value.x.length <= 1000, 400, 'Write a message (up to 1000 characters).');
      Object.assign(value, { uid: user.id, to: String(value.to || '').slice(0, 40), who: String(value.who || '').slice(0, 40), x: value.x.trim(), t: Date.now() });
    }
  }
  if (['appr', 'edone'].includes(collection)) value.by = user.id;
  requireCondition(JSON.stringify(value).length <= 20_000, 413, 'That is too long.');
  await database().insert(vhDocs).values({ collection, id, data: value, updated: Date.now() })
    .onConflictDoUpdate({ target: [vhDocs.collection, vhDocs.id], set: { data: value, updated: Date.now() } });
}

export async function vhUpload(req, user) {
  const type = (req.headers.get('content-type') || '').split(';')[0];
  requireCondition(IMAGE_TYPES.has(type), 400, 'Choose a JPEG, PNG or WebP image.');
  const bytes = await req.arrayBuffer();
  requireCondition(bytes.byteLength > 0 && bytes.byteLength <= 2 * 1024 * 1024, 413, 'That photo is too large.');
  const id = randomUUID();
  await photos().set(id, bytes, { metadata: { type, owner: user.id } });
  return id;
}

export async function vhDeleteAsset(user, id) {
  requireCondition(typeof id === 'string' && /^[0-9a-f-]{32,36}$/.test(id), 400, 'Invalid photo.');
  const found = await photos().getWithMetadata(id);
  if (!found?.value) return;
  await found.value.cancel?.();
  requireCondition(user.admin || found.metadata?.owner === user.id, 403, 'You can only remove your own photo.');
  await photos().delete(id);
}

export async function vhPhoto(id) {
  if (!/^[0-9a-f-]{32,36}$/.test(id || '')) throw new HttpError(404, 'Not found.');
  const found = await photos().getWithMetadata(id);
  if (!found?.value) throw new HttpError(404, 'Not found.');
  return new Response(found.value, { headers: { 'content-type': found.metadata?.type || 'image/jpeg',
    'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff' } });
}

// For the common Home page: a designer's open themes and unread Design Hub notifications.
export async function myDesign(scope, record) {
  const user = access(record);
  if (!user) return { designer: false };
  const db = database();
  const [rows, [unread]] = await Promise.all([
    db.select({ record: assignments.record }).from(assignments).where(and(eq(assignments.scope, scope), eq(assignments.deleted, false))),
    db.select({ total: count() }).from(notifications).where(and(eq(notifications.scope, scope), eq(notifications.userId, user.id), eq(notifications.seen, false))),
  ]);
  const open = rows.map(({ record: row }) => row).filter((row) => row.designerId === user.id && !['Completed'].includes(row.status))
    .sort((a, b) => String(a.deadline || '9999').localeCompare(String(b.deadline || '9999'))).slice(0, 5)
    .map((row) => ({ theme: row.theme, module: row.module, status: row.status, deadline: row.deadline || '', board: row.board, period: row.period }));
  // Reviewers (Staff, reviewers and admins who can review): images waiting for their review, newest first.
  let review = [];
  if (user.role === 'Reviewer' || can(user, 'review')) {
    const waiting = (row) => row.designerId !== user.id && row.status !== 'Completed' && (row.assets || []).filter((image) => image.current && (image.status === 'Submitted'
      || (image.status === AWAITING_SECOND && !(image.reviews || []).some((entry) => entry.actor === user.id && entry.version === image.current.id))));
    const people = await db.select({ id: users.id, name: users.name, discordDisplayName: users.discordDisplayName, preferredName: users.preferredName }).from(users).where(eq(users.scope, scope));
    const names = new Map(people.map((person) => [person.id, displayName(person)]));
    review = rows.map(({ record: row }) => row).map((row) => ({ row, images: waiting(row) })).filter(({ images }) => images.length)
      .map(({ row, images }) => ({ id: row.id, theme: row.theme, module: row.module, period: row.period, deadline: row.deadline || '',
        designer: names.get(row.designerId) || row.designerName || '', images: images.length, second: images.every((image) => image.status === AWAITING_SECOND),
        at: images.map((image) => image.current?.at || image.current?.uploaded || '').sort().at(-1) || '' }))
      .sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 50);
  }
  return { designer: true, open, unread: unread?.total || 0, review, reviewer: user.role === 'Reviewer' || can(user, 'review') };
}
