import { createECDH, createHash } from 'node:crypto';
import { and, desc, eq, gte, inArray } from 'drizzle-orm';
import { sendNotification } from 'web-push';
import { derive } from './auth.js';
import { assignments, database, notifications, subscriptions, users } from './db.js';
import { access, DATE_NOW, requireCondition } from './policy.js';

const pushHosts = /^(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)+push\.apple\.com|(?:[a-z0-9-]+\.)+notify\.windows\.com)$/;
const digest = (...values) => createHash('sha256').update(JSON.stringify(values)).digest('hex');

function vapid() {
  const curve = createECDH('prime256v1');
  for (let attempt = 0; ; attempt++) {
    try { curve.setPrivateKey(derive(`hub/browser-push/${attempt}`)); break; } catch (error) {
      if (error.code !== 'ERR_CRYPTO_INVALID_KEYTYPE' && error.code !== 'ERR_CRYPTO_INVALID_KEYLEN' && !/private key/i.test(error.message)) throw error;
    }
  }
  const privateKey = curve.getPrivateKey();
  return { subject: 'https://imvu-storyteller-designers.netlify.app', publicKey: curve.getPublicKey().toString('base64url'),
    privateKey: Buffer.concat([Buffer.alloc(32 - privateKey.length), privateKey]).toString('base64url') };
}

export const pushKey = () => vapid().publicKey;

export async function updateSubscription(scope, user, body) {
  const input = body.subscription;
  requireCondition(typeof input?.endpoint === 'string' && input.endpoint.length <= 2048, 400, 'Invalid push subscription.');
  let endpoint;
  try { endpoint = new URL(input.endpoint); } catch {}
  requireCondition(endpoint?.protocol === 'https:' && !endpoint.port && !endpoint.username && !endpoint.password && pushHosts.test(endpoint.hostname), 400, 'This browser push service is not supported.');
  const id = digest(scope, user.id, endpoint.href);
  if (body.remove === true) {
    await database().delete(subscriptions).where(eq(subscriptions.id, id));
    return;
  }
  const { p256dh, auth } = input.keys || {};
  requireCondition(typeof p256dh === 'string' && /^[A-Za-z0-9_-]{87}$/.test(p256dh) && typeof auth === 'string' && /^[A-Za-z0-9_-]{22}$/.test(auth), 400, 'Invalid browser push keys.');
  await database().insert(subscriptions).values({ id, scope, userId: user.id, subscription: { endpoint: endpoint.href, keys: { p256dh, auth } } }).onConflictDoNothing();
}

export async function deadlineReminders(scope, person) {
  const db = database();
  const eligible = (await db.select().from(users).where(and(eq(users.scope, scope), person ? eq(users.id, person.id) : undefined)))
    .map(access).filter((user) => user && user.role !== 'Viewer' && user.preferences.deadlines !== false);
  const today = DATE_NOW();
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const ids = new Set(eligible.map((user) => user.id));
  if (!ids.size) return;
  const rows = (await db.select({ record: assignments.record }).from(assignments).where(and(eq(assignments.scope, scope), eq(assignments.deleted, false))))
    
    .map(({ record }) => record).filter((record) =>
      ids.has(record.designerId) &&
      !['Approved', 'Completed'].includes(record.status) &&
      [today, tomorrow].includes(record.deadline)
    );
    
      const reminders = rows.map((row) => ({ id: digest(scope, row.id, row.designerId, row.deadline, today), userId: row.designerId, scope,
        assignment: row.id, kind: 'deadline', message: `${row.theme} — Due ${row.deadline === today ? 'today' : 'tomorrow'} (${row.deadline}).` }));
      if (reminders.length) await db.insert(notifications).values(reminders).onConflictDoNothing();
    }

export async function deliverPush(scope) {
  const db = database();
  const devices = await db.select().from(subscriptions).where(eq(subscriptions.scope, scope));
  if (!devices.length) return;
  const people = await db.select().from(users).where(eq(users.scope, scope));
  const eligible = new Map(people.map(access).filter((user) => user?.preferences.browserPush).map((user) => [user.id, user]));
  if (!eligible.size) return;
  const unsent = await db.select().from(notifications).where(and(eq(notifications.scope, scope), eq(notifications.seen, false), eq(notifications.pushed, false),
    gte(notifications.at, new Date(Date.now() - 90 * 60_000).toISOString()), inArray(notifications.userId, [...eligible.keys()]))).orderBy(desc(notifications.at)).limit(100);
  const groups = Map.groupBy(unsent, (note) => note.userId);
  const flags = { assignment: 'assignments', approval: 'review', secondApproval: 'review', comment: 'review', revision: 'review', rejection: 'review', submission: 'review', deadline: 'deadlines', newTheme: 'newThemes' };
  const key = vapid();
  await Promise.allSettled([...groups].slice(0, 20).map(async ([id, notes]) => {
    const targets = devices.filter((item) => item.userId === id);
    const batches = [notes.filter((note) => !note.publication), ...notes.filter((note) => note.publication).map((note) => [note])];
    await Promise.allSettled(batches.filter((batch) => batch.length).map(async (batch) => {
      const preferred = batch.some((note) => eligible.get(id).preferences[flags[note.kind]] !== false);
      const { publication, message, id: noteId } = batch[0];
      const payload = publication ? {
        title: publication.title, body: message, tag: noteId,
        target: '/?' + new URLSearchParams({ board: publication.board, period: publication.period }),
      } : { body: 'You have new notifications. Sign in to view them.' };
      const sent = preferred ? await Promise.all(targets.map(async (device) => {
        try {
          await sendNotification(device.subscription, JSON.stringify(payload), { vapidDetails: key, TTL: 600, timeout: 5000 });
          return true;
        } catch (error) {
          if ([404, 410].includes(error.statusCode)) {
            await db.delete(subscriptions).where(eq(subscriptions.id, device.id));
            return true;
          }
          return false;
        }
      })) : [];
      if (sent.every(Boolean)) await db.update(notifications).set({ pushed: true }).where(inArray(notifications.id, batch.map((note) => note.id)));
    }));
  }));
}
