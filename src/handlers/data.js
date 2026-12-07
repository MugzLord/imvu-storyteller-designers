import { json } from '../lib/auth.js';
import { signedIn, siteScope } from '../lib/discord.js';
import { adminUsers, history, state, write } from '../lib/store.js';
import { cancelUpload, downloadImage, finishUpload, receiveChunk, startUpload } from '../lib/media.js';
import { deadlineReminders, pushKey, updateSubscription } from '../lib/push.js';
import { HttpError, requireCondition } from '../lib/policy.js';

const actions = new Set([
  'claim', 'cancel', 'assign', 'edit', 'delete',
  'deleteImage', 'submit', 'review', 'comment',
  'approveAll', 'create', 'import', 'permissions',
  'settings', 'preferences', 'profile',
  'markRead', 'markAll',
  'createAnnouncement',
  'editAnnouncement',
  'pinAnnouncement',
  'archiveAnnouncement',
  'deleteAnnouncement',
  'complete', 'reopen'
]);

export async function designData(req) {
  const url = new URL(req.url);
  try {
    const scope = siteScope(req);
    const user = await signedIn(req, scope);
    if (req.method === 'GET') {
      if (url.pathname.endsWith('/image')) return await downloadImage(scope, user, url);
      if (url.searchParams.has('activity')) return json(await history(scope, url, user));
      if (url.searchParams.has('users')) return json(await adminUsers(scope, user));
      if (url.searchParams.has('push')) return json({ key: await pushKey() });
      if (scope !== 'production' && url.searchParams.has('reminders')) await deadlineReminders(scope, user);
      return json(await state(scope, user));
    }
    requireCondition(req.method === 'POST', 405, 'Method not allowed.');
    requireCondition(req.headers.get('origin') === url.origin, 403, 'Only requests from this site are accepted.');
    requireCondition(!user.guest || !url.searchParams.has('upload'), 403, 'This account is view-only.');
    if (url.searchParams.has('upload')) {
      await receiveChunk(req, scope, user, url);
      return json({ ok: true });
    }
    requireCondition((req.headers.get('content-type') || '').split(';')[0] === 'application/json', 400, 'Expected JSON.');
    let body;
    try { body = await req.json(); } catch { throw new HttpError(400, 'Invalid JSON.'); }
    requireCondition(body && typeof body === 'object' && !Array.isArray(body), 400, 'Invalid request.');
    requireCondition(!user.guest || ['markRead', 'markAll'].includes(body.action), 403, 'This account is view-only.');
    if (body.action === 'startUpload') return json({ upload: await startUpload(scope, user, body) });
    if (body.action === 'cancelUpload') { await cancelUpload(scope, user, body); return json({ ok: true }); }
    if (body.action === 'finishUpload') return json({ id: await finishUpload(scope, user, body) });
    if (body.action === 'pushSubscription') { await updateSubscription(scope, user, body); return json({ ok: true }); }
    requireCondition(actions.has(body.action), 400, 'Unknown action.');
    return json({ ok: true, id: await write(scope, user, body) });
  } catch (error) {
    if (error instanceof HttpError) return json({ error: error.message }, error.status);
    console.error('Design Hub request failed', error?.name || 'Error', error?.cause?.code || '');
    return json({ error: 'The hub is temporarily unavailable. Please try again.' }, 503);
  }
}
