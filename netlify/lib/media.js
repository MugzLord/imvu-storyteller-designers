import { createHash, randomUUID } from 'node:crypto';
import { and, count, eq, gt, lt } from 'drizzle-orm';
import { getStore } from '@netlify/blobs';
import sharp from 'sharp';
import { assignments, database, uploads } from './db.js';
import { assignmentKey, write } from './store.js';
import { canUpload, clean, FORMATS, HttpError, requireCondition } from './policy.js';

export const CHUNK = 3 * 1024 * 1024;
const CHUNKS = 5;
const types = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const artwork = () => getStore({ name: 'hub-artwork', consistency: 'strong' });
const expiresAt = () => new Date().toISOString();
const namespace = (scope) => createHash('sha256').update(scope).digest('hex').slice(0, 24);
const path = (scope, id) => `original/${namespace(scope)}/${id}`;
const partKey = (id, index) => `pending/${id}/${index}`;
const ticketKey = (scope, user, id) => and(eq(uploads.id, id), eq(uploads.scope, scope), eq(uploads.sender, user.id));

export async function validateImage(bytes, module, filename) {
  let metadata;
  try {
    metadata = await sharp(bytes, { limitInputPixels: 2_100_000, failOn: 'warning' }).metadata();
  } catch {
    requireCondition(false, 400, 'Choose a valid PNG, JPEG or WebP image with supported dimensions.');
  }
  requireCondition(types[metadata.format] && (metadata.pages || 1) === 1, 400, 'Only still PNG, JPEG and WebP images are supported.');
  const dimensions = metadata.autoOrient || metadata;
  const width = dimensions.width, height = dimensions.height;
  const formats = FORMATS[module] || [];
  const format = formats.find(([, allowedWidth, allowedHeight]) => width === allowedWidth && height === allowedHeight && metadata.width === width && metadata.height === height);
  requireCondition(format, 400, `Unsupported dimensions: ${width} × ${height} px. Use ${formats.map(([, w, h]) => `${w} × ${h}`).join(', ')} px.`);
  try {
    await sharp(bytes, { limitInputPixels: 2_100_000, failOn: 'warning' }).raw().toBuffer();
  } catch {
    requireCondition(false, 400, 'The image could not be decoded. Export a valid image and try again.');
  }
  const extension = metadata.format === 'jpeg' ? 'jpg' : metadata.format;
  const name = clean(filename, 140).replace(/[/\\\u0000-\u001f\u007f]/g, '_').replace(/\.[^.]*$/, '');
  return { format: format[0], width, height, type: types[metadata.format], name: `${name || 'artwork'}.${extension}`, bytes: bytes.byteLength };
}

async function assignment(scope, id) {
  const [result] = await database().select().from(assignments).where(assignmentKey(scope, id));
  requireCondition(result, 404, 'Assignment not found.');
  return result;
}

export async function startUpload(scope, user, body) {
  const result = await assignment(scope, String(body.id || ''));
  requireCondition(!result.deleted && canUpload(user, result.record) && FORMATS[result.record.module], 403, 'You cannot upload to this assignment.');
  const db = database();
  const [pending] = await db.select({ total: count() }).from(uploads).where(and(eq(uploads.scope, scope), eq(uploads.sender, user.id), gt(uploads.expires, expiresAt())));
  requireCondition(pending.total < 8, 429, 'Too many active uploads. Try again shortly.');
  const upload = randomUUID();
  await db.insert(uploads).values({ id: upload, scope, sender: user.id, assignment: result.id, expires: new Date(Date.now() + 15 * 60_000).toISOString() });
  return upload;
}

async function findTicket(scope, user, id) {
  const [ticket] = await database().select().from(uploads).where(and(ticketKey(scope, user, id), gt(uploads.expires, expiresAt())));
  requireCondition(ticket, 404, 'Upload expired. Start again.');
  return ticket;
}

export async function receiveChunk(req, scope, user, url) {
  const index = Number(url.searchParams.get('part'));
  requireCondition(url.searchParams.has('part') && Number.isInteger(index) && index >= 0 && index < CHUNKS, 400, 'Invalid upload chunk.');
  requireCondition(req.headers.get('content-type') === 'application/octet-stream', 400, 'Invalid upload content.');
  const ticket = await findTicket(scope, user, url.searchParams.get('upload') || '');
  const bytes = await req.arrayBuffer();
  requireCondition(bytes.byteLength > 0 && bytes.byteLength <= CHUNK, 413, 'Upload chunk is too large.');
  requireCondition((await artwork().set(partKey(ticket.id, index), bytes, { onlyIfNew: true })).modified, 409, 'This upload chunk already exists.');
}

async function removeTicket(ticket) {
  const store = artwork();
  await Promise.all(Array.from({ length: CHUNKS }, (_, index) => store.delete(partKey(ticket.id, index))));
  await database().delete(uploads).where(eq(uploads.id, ticket.id));
}

export async function finishUpload(scope, user, body) {
  const ticket = await findTicket(scope, user, String(body.upload || ''));
  const size = body.parts;
  requireCondition(Number.isInteger(size) && size > 0 && size <= CHUNKS, 400, 'Invalid upload size.');
  const key = ticketKey(scope, user, ticket.id);
  const [locked] = await database().update(uploads).set({ expires: expiresAt() }).where(and(key, gt(uploads.expires, expiresAt()))).returning();
  requireCondition(locked, 409, 'The image is already being processed.');
  const store = artwork();
  const id = randomUUID();
  let saved = false;
  try {
    const result = await assignment(scope, ticket.assignment);
    requireCondition(!result.deleted && canUpload(user, result.record), 403, 'You cannot upload to this assignment.');
    const parts = await Promise.all(Array.from({ length: size }, (_, index) => store.get(partKey(ticket.id, index), { type: 'arrayBuffer' })));
    requireCondition(parts.every((part, index) => part?.byteLength && (index === size - 1 || part.byteLength === CHUNK)), 400, 'The upload is incomplete.');
    const bytes = Buffer.concat(parts.map((part) => Buffer.from(part)));
    const image = { ...await validateImage(bytes, result.record.module, body.name), id };
    await store.set(path(scope, id), bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    saved = true;
    return await write(scope, user, { action: 'upload', id: result.id, asset: body.asset, expected: body.expected, verifiedImage: image });
  } catch (error) {
    if (saved && error instanceof HttpError) await store.delete(path(scope, id)).catch(() => {});
    throw error;
  } finally {
    await removeTicket(ticket).catch(() => {});
  }
}

export async function cancelUpload(scope, user, body) {
  await removeTicket(await findTicket(scope, user, String(body.upload || '')));
}

export async function removeExpiredUploads() {
  const cutoff = new Date(Date.now() - 5 * 60_000).toISOString();
  const expired = await database().select().from(uploads).where(lt(uploads.expires, cutoff)).limit(50);
  await Promise.allSettled(expired.map(removeTicket));
}

export async function downloadImage(scope, user, url) {
  const result = await assignment(scope, url.searchParams.get('assignment') || '');
  const id = url.searchParams.get('id');
  const asset = result.record.assets.find((image) => image.current?.id === id || image.versions.some((version) => version.id === id));
  const current = asset?.current?.id === id;
  const version = current ? asset.current : asset?.versions.find((image) => image.id === id);
  requireCondition(version && ((current ? asset.status : version.reviewStatus) !== 'Draft' || version.userId === user.id), 404, 'Image not found.');
  const stream = await artwork().get(path(scope, id), { type: 'stream' });
  requireCondition(stream, 404, 'Image not found.');
  const filename = encodeURIComponent(version.name.toWellFormed()).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16)}`);
  return new Response(stream, { headers: { 'content-type': version.type, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff',
    'content-disposition': `${url.searchParams.has('download') ? 'attachment' : 'inline'}; filename*=UTF-8''${filename}` } });
}
