import { createHash, randomUUID } from 'node:crypto';
import { and, count, eq, gt, lt } from '../vendor/drizzle.js';
import { fileStore } from './files.js';
import { assignments, database, uploads } from './db.js';
import { assignmentKey, write } from './store.js';
import { canUpload, clean, FORMATS, HttpError, requireCondition } from './policy.js';

export const CHUNK = 3 * 1024 * 1024;
const CHUNKS = 5;
const types = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const artwork = () => fileStore('hub-artwork');
const expiresAt = () => new Date().toISOString();
const namespace = (scope) => createHash('sha256').update(scope).digest('hex').slice(0, 24);
const path = (scope, id) => `original/${namespace(scope)}/${id}`;
const partKey = (id, index) => `pending/${id}/${index}`;
const ticketKey = (scope, user, id) => and(eq(uploads.id, id), eq(uploads.scope, scope), eq(uploads.sender, user.id));

// Reads the size and type from the image header (Cloudflare can't run the "sharp" image library).
export function imageInfo(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const ascii = (start, length) => String.fromCharCode(...b.subarray(start, start + length));
  if (b.length > 24 && b[0] === 0x89 && ascii(1, 3) === 'PNG') {
    let animated = false;
    for (let at = 8; at + 8 <= b.length;) {
      const length = view.getUint32(at), type = ascii(at + 4, 4);
      if (type === 'acTL') animated = true;
      if (type === 'IDAT' || type === 'IEND') break;
      at += 12 + length;
    }
    return { format: 'png', width: view.getUint32(16), height: view.getUint32(20), pages: animated ? 2 : 1 };
  }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    for (let at = 2; at + 9 < b.length;) {
      if (b[at] !== 0xff) { at++; continue; }
      const marker = b[at + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { at += 2; continue; }
      const length = view.getUint16(at + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { format: 'jpeg', height: view.getUint16(at + 5), width: view.getUint16(at + 7), pages: 1 };
      }
      at += 2 + length;
    }
    return null;
  }
  if (b.length > 30 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') {
    const chunk = ascii(12, 4);
    if (chunk === 'VP8X') {
      const animated = (b[20] & 0x02) !== 0;
      return { format: 'webp', width: 1 + (b[24] | b[25] << 8 | b[26] << 16), height: 1 + (b[27] | b[28] << 8 | b[29] << 16), pages: animated ? 2 : 1 };
    }
    if (chunk === 'VP8 ') return { format: 'webp', width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff, pages: 1 };
    if (chunk === 'VP8L') {
      const bits = view.getUint32(21, true);
      return { format: 'webp', width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1, pages: 1 };
    }
  }
  return null;
}

export async function validateImage(bytes, module, filename) {
  const metadata = imageInfo(bytes);
  requireCondition(metadata && types[metadata.format], 400, 'Choose a valid PNG, JPEG or WebP image with supported dimensions.');
  requireCondition(metadata.pages === 1, 400, 'Only still PNG, JPEG and WebP images are supported.');
  requireCondition(metadata.width * metadata.height <= 2_100_000, 400, 'Choose a valid PNG, JPEG or WebP image with supported dimensions.');
  const width = metadata.width, height = metadata.height;
  const formats = FORMATS[module] || [];
  const format = formats.find(([, allowedWidth, allowedHeight]) => width === allowedWidth && height === allowedHeight);
  requireCondition(format, 400, `Unsupported dimensions: ${width} × ${height} px. Use ${formats.map(([, w, h]) => `${w} × ${h}`).join(', ')} px.`);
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
