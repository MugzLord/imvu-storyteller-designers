import { runtime } from './env.js';

// Private backup to a Cloudflare R2 bucket (binding BACKUP), run with the hourly tasks.
// - Files: every uploaded photo and artwork in KV is copied once to files/<same key>. Copies of images still on the
//   site are always kept. When an image is deleted from the site, its copy is kept for DELETED_DAYS, then removed.
// - Database: once a day, each table is saved as JSON to db/<YYYY-MM-DD>/. The last KEEP_DAYS days are kept.
// Without a BACKUP binding this does nothing, so the site works the same before the bucket exists.

const FILE_PREFIXES = ['vh-assets/', 'hub-artwork/original/'];
const FILES_PER_RUN = 25; // keeps each run short; anything left over is copied in the next hourly run
const TABLES_PER_RUN = 4;
const ROWS_PER_PART = 2000;
const KEEP_DAYS = 30;
const DELETED_DAYS = 90;
const DELETED_INDEX = 'files/_deleted.json'; // backup key -> when it was first seen missing from the site
// Login sessions (they hold Discord tokens) and half-finished uploads are not worth keeping.
const SKIP_TABLES = new Set(['hub_sessions', 'hub_uploads']);

async function listKv(kv, prefix) {
  const keys = [];
  let cursor;
  do {
    const page = await kv.list({ prefix, cursor });
    keys.push(...page.keys.map((key) => key.name));
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return keys;
}

async function listR2(bucket, prefix, delimiter) {
  const keys = [], folders = [];
  let cursor;
  do {
    const page = await bucket.list({ prefix, cursor, delimiter });
    keys.push(...page.objects.map((object) => object.key));
    folders.push(...(page.delimitedPrefixes || []));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return { keys, folders };
}

async function syncFiles(kv, bucket) {
  let copied = 0, waiting = 0;
  const now = Date.now();
  const deleted = (await (await bucket.get(DELETED_INDEX))?.json().catch(() => null)) || {};
  const before = JSON.stringify(deleted);
  let removed = 0;
  for (const prefix of FILE_PREFIXES) {
    const saved = new Set((await listR2(bucket, 'files/' + prefix)).keys);
    const live = await listKv(kv, prefix);
    const onSite = new Set(live.map((key) => 'files/' + key));
    const missing = live.filter((key) => !saved.has('files/' + key));
    waiting += missing.length;
    for (const key of missing) {
      if (copied >= FILES_PER_RUN) break;
      const found = await kv.getWithMetadata(key, { type: 'arrayBuffer' });
      if (!found?.value) continue;
      const meta = found.metadata || {};
      const contentType = meta.type || 'application/octet-stream';
      await bucket.put('files/' + key, found.value, {
        httpMetadata: { contentType },
        customMetadata: Object.fromEntries(Object.entries(meta).map(([name, value]) => [name, String(value)])),
      });
      copied++;
    }
    // Images deleted from the site: note when they went, and remove the copy DELETED_DAYS later.
    const gone = [...saved].filter((key) => !onSite.has(key));
    // Safety: if most copies look deleted at once, the site's storage is probably unreachable or swapped, so change nothing.
    if (gone.length > 10 && gone.length > saved.size / 2) {
      console.error('Backup: most images look deleted from the site; leaving the backup untouched.');
      continue;
    }
    for (const key of Object.keys(deleted)) if (key.startsWith('files/' + prefix) && (onSite.has(key) || !saved.has(key))) delete deleted[key];
    const expired = [];
    for (const key of gone) {
      deleted[key] ??= now;
      if (now - deleted[key] >= DELETED_DAYS * 86400_000) expired.push(key);
    }
    for (let at = 0; at < expired.length; at += 1000) await bucket.delete(expired.slice(at, at + 1000));
    for (const key of expired) delete deleted[key];
    removed += expired.length;
  }
  if (JSON.stringify(deleted) !== before) await bucket.put(DELETED_INDEX, JSON.stringify(deleted), { httpMetadata: { contentType: 'application/json' } });
  return { copied, left: waiting - copied, removed, waitingToRemove: Object.keys(deleted).length };
}

async function snapshotDatabase(db, bucket) {
  const day = new Date().toISOString().slice(0, 10);
  const folder = `db/${day}/`;
  const done = new Set((await listR2(bucket, folder + '_done/')).keys.map((key) => key.slice((folder + '_done/').length)));
  const { results: tables } = await db.prepare(
    "SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%'"
  ).all();
  if (!done.has('_schema')) {
    await bucket.put(folder + 'schema.sql', tables.map((table) => table.sql + ';').join('\n') + '\n', { httpMetadata: { contentType: 'text/plain' } });
    await bucket.put(folder + '_done/_schema', '');
    await removeOldSnapshots(bucket, day);
  }
  let saved = 0;
  for (const { name } of tables) {
    if (SKIP_TABLES.has(name) || done.has(name) || saved >= TABLES_PER_RUN) continue;
    for (let part = 0; ; part++) {
      const { results } = await db.prepare(`SELECT * FROM "${name.replace(/"/g, '""')}" LIMIT ? OFFSET ?`)
        .bind(ROWS_PER_PART, part * ROWS_PER_PART).all();
      if (part === 0 || results.length) {
        await bucket.put(`${folder}${name}.${part}.json`, JSON.stringify(results), { httpMetadata: { contentType: 'application/json' } });
      }
      if (results.length < ROWS_PER_PART) break;
    }
    await bucket.put(folder + '_done/' + name, '');
    saved++;
  }
  return { day, saved };
}

async function removeOldSnapshots(bucket, today) {
  const cutoff = new Date(Date.parse(today) - KEEP_DAYS * 86400_000).toISOString().slice(0, 10);
  const { folders } = await listR2(bucket, 'db/', '/');
  for (const folder of folders) {
    const day = folder.slice('db/'.length, -1);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day >= cutoff) continue;
    const { keys } = await listR2(bucket, folder);
    for (let at = 0; at < keys.length; at += 1000) await bucket.delete(keys.slice(at, at + 1000));
  }
}

export async function backup() {
  const { env } = runtime();
  if (!env.BACKUP) return { skipped: 'No BACKUP bucket is bound yet.' };
  const files = await syncFiles(env.FILES, env.BACKUP);
  const database = await snapshotDatabase(env.DB, env.BACKUP);
  return { files, database };
}
