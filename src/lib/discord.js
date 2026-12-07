import { cfg } from './env.js';
import { randomUUID } from 'node:crypto';
import { and, eq } from '../vendor/drizzle.js';
import { decryptGrant, encryptGrant, getUser, SESSION_HOURS } from './auth.js';
import { database, sessions, users } from './db.js';
import { access, HttpError, isAllowlisted, isGuest, requireCondition, volunteer } from './policy.js';
import { ensureMember, logEvent, withMember } from './vhlog.js';

const RECHECK_MS = 5 * 60_000;

export function siteScope(req) {
  const host = new URL(req.url).hostname;
  return host === new URL(cfg('SITE_URL')).hostname ? 'production' : `preview:${host}`;
}

const tokenRequest = (params) => fetch('https://discord.com/api/oauth2/token', {
  method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ client_id: cfg('DISCORD_CLIENT_ID'), client_secret: cfg('DISCORD_CLIENT_SECRET'), ...params }),
  signal: AbortSignal.timeout(7000),
});

const readGrant = async (response) => {
  const grant = await response.json();
  requireCondition(grant.access_token && grant.refresh_token && Number.isFinite(grant.expires_in), 403, 'Discord did not grant access. Please sign in again.');
  return { access: grant.access_token, refresh: grant.refresh_token, expires: Date.now() + grant.expires_in * 1000 };
};

export async function exchangeCode(code, origin) {
  const response = await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: origin + '/api/callback' });
  if (!response.ok) {
    // Show Discord's short reason (for example invalid_client or a rate limit) so problems are easy to spot.
    let reason = '';
    try { const body = await response.clone().json(); reason = body.error || body.message || ''; } catch { reason = ''; }
    console.error('Discord token exchange failed', response.status, reason);
    // Only the app ID ending and the secret's length are shown (never the secret), to spot a wrong paste.
    const hint = response.status === 401 ? ` · app …${cfg('DISCORD_CLIENT_ID').slice(-4)} · secret ${cfg('DISCORD_CLIENT_SECRET').length} chars` : '';
    throw new HttpError(403, `Discord login failed (${response.status}${reason ? ' ' + String(reason).slice(0, 60) : ''}${hint}). Please try again.`);
  }
  return readGrant(response);
}

async function discordProfile(grant) {
  const guildId = cfg('DISCORD_GUILD_ID');
  requireCondition(/^\d+$/.test(guildId || ''), 503, 'The Discord server is not configured.');
  const read = (path = '') => fetch(`https://discord.com/api/v10/users/@me${path}`, {
    headers: { authorization: 'Bearer ' + grant.access }, signal: AbortSignal.timeout(7000),
  });
  async function refresh() {
    const result = await tokenRequest({ grant_type: 'refresh_token', refresh_token: grant.refresh });
    if (result.status === 400 || result.status === 401) return false;
    requireCondition(result.ok, 503, 'Discord is temporarily unavailable.');
    grant = await readGrant(result);
    return true;
  }
  if (grant.expires < Date.now() + 60_000 && !(await refresh())) return { grant, profile: null };
  const memberPath = `/guilds/${guildId}/member`;
  let response = await read(memberPath);
  if (response.status === 401 && await refresh()) response = await read(memberPath);
  if (response.status === 401) return { grant, profile: null };
  if ([403, 404].includes(response.status)) {
    if (!cfg('ALLOWED_DISCORD_USER_IDS')?.trim()) return { grant, profile: null };
    response = await read();
    if ([401, 403, 404].includes(response.status)) return { grant, profile: null };
    requireCondition(response.ok, 503, 'Discord is temporarily unavailable.');
    const user = await response.json();
    return { grant, profile: isAllowlisted(user?.id) ? profileFor(user, null, guildId) : null };
  }
  requireCondition(response.ok, 503, 'Discord is temporarily unavailable.');
  const member = await response.json();
  return { grant, profile: profileFor(member?.user, member, guildId) };
}

function profileFor(profile, member, guildId) {
  requireCondition(typeof profile?.id === 'string' && /^\d+$/.test(profile.id) && profile.username, 503, 'Discord profile was unavailable.');
  const extension = (hash) => hash.startsWith('a_') ? 'gif' : 'png';
  const avatar = member?.avatar
    ? `https://cdn.discordapp.com/guilds/${guildId}/users/${profile.id}/avatars/${member.avatar}.${extension(member.avatar)}`
    : profile.avatar ? `https://cdn.discordapp.com/avatars/${profile.id}/${profile.avatar}.${extension(profile.avatar)}`
      : `https://cdn.discordapp.com/embed/avatars/${profile.discriminator === '0' ? (BigInt(profile.id) >> 22n) % 6n : Number(profile.discriminator || 0) % 5}.png`;
  return { id: profile.id, name: profile.username, discordDisplayName: member?.nick || profile.global_name || profile.username,
    avatar, roles: member?.roles || [], member: !!member && !member.pending };
}

const eligibleProfile = (profile) => profile?.member || isAllowlisted(profile?.id) || isGuest(profile?.id);
const userKey = (scope, id) => and(eq(users.scope, scope), eq(users.id, id));
async function upsertProfile(tx, scope, profile) {
  const { id, ...fields } = profile;
  const [saved] = await tx.insert(users).values({ scope, id, ...fields })
    .onConflictDoUpdate({ target: [users.scope, users.id], set: fields }).returning();
  return saved;
}

export async function createSession(scope, grant) {
  const checked = await discordProfile(grant);
  requireCondition(eligibleProfile(checked.profile), 403, 'Your Discord account does not have access to this hub.');
  const saved = await upsertProfile(database(), scope, checked.profile);
  requireCondition(access(saved) || volunteer(saved), 403, 'Your Discord account does not have access to this hub.');
  const sid = randomUUID();
  const exp = Date.now() + SESSION_HOURS * 3600e3;
  await database().insert(sessions).values({ id: sid, scope, userId: saved.id, grant: await encryptGrant(checked.grant),
    checked: new Date().toISOString(), expires: new Date(exp).toISOString() });
  const vol = volunteer(saved);
  if (vol) await ensureMember(vol);
  const who = await withMember(vol).catch(() => null);
  await logEvent({ id: saved.id, name: who?.name || saved.discordDisplayName || saved.name }, 'login');
  return { id: saved.id, sid, exp };
}

// Checks the login cookie and returns the stored Discord profile (rechecked with Discord every 5 minutes).
export async function session(req, scope) {
  const credentials = getUser(req);
  if (!credentials?.sid) throw new HttpError(401, 'Sign in with Discord.');
  const db = database();
  const key = and(eq(sessions.id, credentials.sid), eq(sessions.scope, scope), eq(sessions.userId, credentials.id));
  const columns = { checked: sessions.checked, expires: sessions.expires };
  const [session] = await db.select(columns).from(sessions).where(key);
  requireCondition(session && Date.parse(session.expires) > Date.now(), 401, 'Your session expired. Sign in again.');
  if (Date.now() - Date.parse(session.checked) >= RECHECK_MS) {
    const valid = await db.transaction(async (tx) => {
      const [locked] = await tx.select().from(sessions).where(key);
      if (!locked) return false;
      if (Date.now() - Date.parse(locked.checked) < RECHECK_MS) return true;
      const checked = await discordProfile(await decryptGrant(locked.grant));
      if (checked.profile?.id !== credentials.id || !eligibleProfile(checked.profile)) {
        if (!checked.profile || checked.profile.id === credentials.id) {
          await tx.update(users).set({ member: false }).where(userKey(scope, credentials.id));
          await tx.delete(sessions).where(and(eq(sessions.scope, scope), eq(sessions.userId, credentials.id)));
        }
        return false;
      }
      await upsertProfile(tx, scope, checked.profile);
      await tx.update(sessions).set({ checked: new Date().toISOString(), grant: await encryptGrant(checked.grant) }).where(key);
      return true;
    });
    requireCondition(valid, 403, 'Your Discord account does not have access to this hub.');
  }
  const [record] = await db.select().from(users).where(userKey(scope, credentials.id));
  requireCondition(record, 401, 'Sign in with Discord.');
  return record;
}

// Design Hub only: designers and approved accounts.
export async function signedIn(req, scope) {
  const record = await session(req, scope);
  const user = access(record);
  requireCondition(user, 403, 'The Design Hub is only for designers.');
  return user;
}

// The whole site: any volunteer.
export async function volunteerIn(req, scope) {
  const user = volunteer(await session(req, scope));
  requireCondition(user, 403, 'Your Discord account does not have access to this hub.');
  return withMember(user);
}

export async function resolveUser(db, scope, id) {
  const [record] = await db.select().from(users).where(userKey(scope, id));
  const user = access(record);
  requireCondition(user, 403, 'Your Discord account does not have access to this hub.');
  return user;
}

export async function revokeSession(req, scope) {
  const credentials = getUser(req);
  if (credentials?.sid) await database().delete(sessions).where(and(eq(sessions.id, credentials.sid), eq(sessions.scope, scope)));
}
