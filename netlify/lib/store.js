import { createHash, randomUUID } from 'node:crypto';
import { and, count, desc, eq, lt, ne, sql } from 'drizzle-orm';
import { getStore } from '@netlify/blobs';
import { activity, announcements, assignments, database, notifications, settings, users } from './db.js';
import { resolveUser } from './discord.js';
import { access, AWAITING_SECOND, can, DEFAULT_BOARDS, discordDefaultRole, displayName, isAllowlisted, officialForm, ownerId, permissions, preferredNameValue, requireCondition, userAccessChange, validDate } from './policy.js';
import { changeAssignment, newTheme } from './workflow.js';
import { legacyRows } from './legacy.js';

export const assignmentKey = (scope, id) => and(eq(assignments.scope, scope), eq(assignments.id, id));
export const userKey = (scope, id) => and(eq(users.scope, scope), eq(users.id, id));
const settingsKey = (scope) => eq(settings.scope, scope);
const notesKey = (scope, id) => and(eq(notifications.scope, scope), eq(notifications.userId, id));
const stableId = (...parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const reportingMonth = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export async function getSettings(scope) {
  const db = database();
  const [existing] = await db.select().from(settings).where(settingsKey(scope));
  if (existing) return existing;
  const source = scope === 'production' ? await getStore({ name: 'dtod', consistency: 'strong' }).get('state', { type: 'json' }) : null;
  const boards = [...DEFAULT_BOARDS, ...(source?.boards || []).filter((item) => item?.id && item?.name && !DEFAULT_BOARDS.some((board) => board.id === item.id))];
  return db.transaction(async (tx) => {
    const [created] = await tx.insert(settings).values({ scope, boards }).onConflictDoNothing().returning();
    if (created) {
      const restored = legacyRows(source, boards);
      if (restored.length) await tx.insert(assignments).values(restored.map((record) => ({ scope, id: record.id, record })));
      return created;
    }
    const [saved] = await tx.select().from(settings).where(settingsKey(scope));
    return saved;
  });
}

export async function directory(db, scope) {
  return (await db.select().from(users).where(eq(users.scope, scope))).map(access).filter(Boolean);
}

const publicUser = ({ id, name, avatar, role }) => ({ id, name, avatar, role });
const ownAsset = (user, row, image) => user.id === row.designerId || (!image.current || image.status !== 'Draft');
export async function state(scope, user) {
  const db = database();
  const configuration = await getSettings(scope);
  const period = new Date().toISOString().slice(0, 7);
  const [stored, people, notes, [unread], cancellations] = await Promise.all([
    db.select({ record: assignments.record }).from(assignments).where(and(eq(assignments.scope, scope), eq(assignments.deleted, false))),
    directory(db, scope),
    db.select().from(notifications).where(notesKey(scope, user.id)).orderBy(desc(notifications.at)).limit(100),
    db.select({ total: count() }).from(notifications).where(and(notesKey(scope, user.id), eq(notifications.seen, false))),
    can(user, 'assign') || can(user, 'deadline') ? db.select({ actor: activity.actor, name: activity.name, total: count() }).from(activity).where(and(eq(activity.scope, scope),
      eq(activity.action, 'cancel'), sql`${activity.detail}->>'period' = ${period}`)).groupBy(activity.actor, activity.name) : [],
  ]);

  const announcementRows = await db.select()
  .from(announcements)
  .where(and(
    eq(announcements.scope, scope),
    user.role === 'Admin'
      ? undefined
      : eq(announcements.archived, false)
  ))
  .orderBy(
    desc(announcements.pinned),
    desc(announcements.createdAt)
  );
  const names = new Map(people.map((person) => [person.id, person.name]));
  return {
    announcements: announcementRows,
    user, boards: configuration.boards, period, permissions, cancellations, users: people.map(publicUser),
    notes: notes.map(({ id, assignment, message, publication, at, seen }) => ({ id, assignment, message, publication, at, seen })), unread: unread.total,
    form: user.owner ? configuration.form : undefined,
    rows: stored.map(({ record }) => ({ ...record, designerName: names.get(record.designerId) || record.designerName,
    pending: record.assets.some((image) => image.current && ['Submitted', AWAITING_SECOND].includes(image.status)),
    assets: record.assets.filter((image) => ownAsset(user, record, image)), form: officialForm(user, record, configuration) })),
  };
}

export async function history(scope, url, user) {
  const year = url.searchParams.get('year');
  const month = url.searchParams.get('month');
  const board = url.searchParams.get('board');
  const before = url.searchParams.get('before');
  const cursor = url.searchParams.get('cursor');
  const conditions = [eq(activity.scope, scope)];
  if (user.role !== 'Admin') {
    for (const action of ['import', 'createAnnouncement', 'editAnnouncement', 'pinAnnouncement', 'archiveAnnouncement', 'deleteAnnouncement']) conditions.push(ne(activity.action, action));
  }
  if (/^\d{4}$/.test(year || '')) conditions.push(sql`coalesce(${activity.detail}->>'period', to_char(${activity.at} at time zone 'UTC', 'YYYY-MM')) like ${year + '-%'}`);
  if (/^(0[1-9]|1[0-2])$/.test(month || '')) conditions.push(sql`right(coalesce(${activity.detail}->>'period', to_char(${activity.at} at time zone 'UTC', 'YYYY-MM')), 2) = ${month}`);
  if (board && board !== 'all') conditions.push(sql`${activity.detail}->>'board' = ${board}`);
  if (cursor && Number.isFinite(Date.parse(before))) conditions.push(sql`(${activity.at}, ${activity.id}) < (${before}::timestamptz, ${cursor})`);
  const records = await database().select().from(activity).where(and(...conditions)).orderBy(desc(activity.at), desc(activity.id)).limit(100);
  return records.map(({ scope: _scope, ...entry }) => entry.action === 'settings' && !user.owner ? {
    ...entry, detail: { ...entry.detail, before: 'Owner only', after: 'Owner only' },
  } : entry);
}

export async function adminUsers(scope, user) {
  requireCondition(can(user, 'manageUsers'), 403, 'You cannot manage user roles.');
  const people = await database().select().from(users).where(eq(users.scope, scope));
  return people.filter((person) => user.owner ? person.member || isAllowlisted(person.id) || Array.isArray(person.permissions) : access(person)).map((person) => ({
    ...publicUser(access(person) || { ...person, name: displayName(person), role: '' }), discordUsername: person.name,
    owner: person.id === ownerId(), member: person.member, permissions: user.owner ? person.permissions || [] : [],
    applicationRole: person.applicationRole, discordDefaultRole: discordDefaultRole(person),
  }));
}

function audit(tx, scope, user, action, text, before, after, row) {
  return tx.insert(activity).values({ id: randomUUID(), scope, actor: user.id, name: user.name, action,
    detail: { text, before, after, assignment: row?.id, theme: row?.theme, board: row?.board, period: row?.period } });
}

export function notify(tx, scope, recipients, row, kind, message) {
  const unique = [...new Set(recipients.filter(Boolean))];
  if (!unique.length) return;
  return tx.insert(notifications).values(unique.map((userId) => ({ id: randomUUID(), scope, userId, assignment: row.id, kind,
    message: `${row.theme} — ${message}` }))).onConflictDoNothing();
}

export async function write(scope, actor, input) {
  const { action } = input;
  await getSettings(scope);
  return database().transaction(async (tx) => {
    const [configuration] = await tx.select().from(settings).where(settingsKey(scope)).for('update');
    const user = await resolveUser(tx, scope, actor.id);
    if (action === 'markRead' || action === 'markAll') {
      await tx.update(notifications).set({ seen: true }).where(and(notesKey(scope, user.id),
        action === 'markRead' ? eq(notifications.id, String(input.id || '')) : undefined));
      return;
    }
    if (action === 'preferences') {
      const fields = ['newThemes', 'review', 'deadlines', 'assignments', 'browserPush'];
      const preferences = Object.fromEntries(fields.map((key) => [key, typeof input[key] === 'boolean' ? input[key] : user.preferences[key] ?? key !== 'browserPush']));
      await tx.update(users).set({ preferences }).where(userKey(scope, user.id));
      return;
    }
    if (action === 'profile') {
      requireCondition(Object.keys(input).every((key) => key === 'action' || key === 'displayName'), 400, 'Only your preferred display name can be edited here.');
      const preferredName = preferredNameValue(input.displayName);
      const [current] = await tx.select().from(users).where(userKey(scope, user.id)).for('update');
      if (current.preferredName === preferredName) return;
      await tx.update(users).set({ preferredName }).where(userKey(scope, user.id));
      const next = { ...current, preferredName };
      const snapshot = (person) => ({ userId: person.id, displayName: displayName(person), preferredName: person.preferredName });
      await audit(tx, scope, user, action, 'updated their preferred display name', snapshot(current), snapshot(next));
      return;
    }
    if (action === 'permissions') {
      requireCondition(can(user, 'manageUsers'), 403, 'You cannot manage user roles.');
      requireCondition(typeof input.id === 'string' && /^\d+$/.test(input.id), 400, 'Select a valid Discord user.');
      const [target] = await tx.select().from(users).where(userKey(scope, input.id)).for('update');
      const next = userAccessChange(user, target, input);
      const priorPermissions = Array.isArray(target.permissions) ? [...target.permissions].sort() : null;
      if (target.applicationRole === next.applicationRole && JSON.stringify(priorPermissions) === JSON.stringify(next.permissions)) return;
      const snapshot = (person) => ({ userId: person.id, role: access(person)?.role ?? null, applicationRole: person.applicationRole, permissions: person.permissions });
      const before = snapshot(target), after = snapshot({ ...target, ...next });
      const change = before.role !== after.role || before.applicationRole !== after.applicationRole ?
        'updated the application role for' : 'updated administrator permissions for';
      await tx.update(users).set(next).where(userKey(scope, target.id));
      await audit(tx, scope, user, action, `${change} ${displayName(target)}`, before, after);
      return;
    }
    if (action === 'settings') {
      requireCondition(user.owner, 403, 'Only the owner can change system settings.');
      const value = typeof input.form === 'string' ? input.form.trim() : null;
      let link;
      if (value) { try { link = new URL(value); } catch {} }
      requireCondition(value === '' || (value?.length <= 2000 && link?.protocol === 'https:' && !link.username && !link.password), 400, 'Use a valid HTTPS form URL.');
      await tx.update(settings).set({ form: value }).where(settingsKey(scope));
      await audit(tx, scope, user, action, 'updated the Shopping Guide official form setting', { form: configuration.form }, { form: value });
      return;
    }

        if ([
      'createAnnouncement',
      'editAnnouncement',
      'pinAnnouncement',
      'archiveAnnouncement',
      'deleteAnnouncement'
    ].includes(action)) {

      requireCondition(
        user.role === 'Admin',
        403,
        'Only administrators can manage announcements.'
      );

      const now = new Date().toISOString();

      const validateContent = () => {
        const title = typeof input.title === 'string'
          ? input.title.trim() : '';

        const content = typeof input.content === 'string'
          ? input.content.trim() : '';

        const category = input.category || 'General';

        requireCondition(
          title.length > 0 && title.length <= 200,
          400,
          'Enter a valid announcement title.'
        );

        requireCondition(
          content.length > 0 && content.length <= 75000,
          400,
          'Enter valid announcement content.'
        );

        requireCondition(
          ['General', 'DTOD', 'Shopping Guide'].includes(category),
          400,
          'Invalid announcement category.'
        );

        return { title, content, category };
      };

      if (action === 'createAnnouncement') {
        const values = validateContent();

        const record = {
          scope,
          id: randomUUID(),
          ...values,
          authorId: user.id,
          authorName: user.name,
          pinned: input.pinned === true,
          archived: false,
          createdAt: now,
          updatedAt: now
        };

        await tx.insert(announcements).values(record);
        const recipients = (await directory(tx, scope))
          .filter((person) => person.id !== user.id);

        for (let index = 0; index < recipients.length; index += 100) {
          await tx.insert(notifications).values(
            recipients.slice(index, index + 100).map((person) => ({
              id: stableId(
                'announcement-notice',
                scope,
                record.id,
                person.id
              ),
              scope,
              userId: person.id,
              assignment: record.id,
              kind: 'announcement',
              pushed: true,
              message: `New announcement: ${record.title}`,
              publication: {
                type: 'announcement',
                announcementId: record.id,
                title: record.title
              }
            }))
          ).onConflictDoNothing();
        }
        

        await audit(
          tx, scope, user, action,
          `published announcement: ${record.title}`,
          null, record
        );

        return record.id;
      }

      const key = and(
        eq(announcements.scope, scope),
        eq(announcements.id, String(input.id || ''))
      );

      const [existing] = await tx.select()
        .from(announcements)
        .where(key)
        .for('update');

      requireCondition(
        existing,
        404,
        'Announcement not found.'
      );

      if (action === 'deleteAnnouncement') {
        await tx.delete(announcements).where(key);

        await audit(
          tx, scope, user, action,
          `deleted announcement: ${existing.title}`,
          existing, null
        );

        return existing.id;
      }

      let changes = { updatedAt: now };

      if (action === 'editAnnouncement') {
        changes = {
          ...changes,
          ...validateContent()
        };
      }

      if (action === 'pinAnnouncement') {
        changes.pinned = !existing.pinned;
      }

      if (action === 'archiveAnnouncement') {
        changes.archived = !existing.archived;

        if (changes.archived) {
          changes.pinned = false;
        }
      }

      await tx.update(announcements)
        .set(changes)
        .where(key);

      await audit(
        tx, scope, user, action,
        `updated announcement: ${existing.title}`,
        existing,
        { ...existing, ...changes }
      );

      return existing.id;
    }
    if (action === 'create' || action === 'import') {
      requireCondition(can(user, action), 403, 'You do not have permission for this action.');
      requireCondition(typeof input.requestId === 'string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(input.requestId), 400, 'Reopen the publishing form and try again.');
      const publicationId = stableId('theme-publication', scope, user.id, action, input.requestId.toLowerCase());
      const [published] = await tx.select({ id: assignments.id }).from(assignments).where(assignmentKey(scope, publicationId));
      if (published) return published.id;
      const source = action === 'create' ? [input] : input.rows;
      requireCondition(Array.isArray(source) && source.length > 0 && source.length <= 100, 400, 'Create or import 1–100 themes at a time.');
      requireCondition(source.every((item) => item && typeof item === 'object'), 400, 'Invalid theme records.');
      const managesDeadlines = can(user, 'deadline');
      requireCondition(managesDeadlines || source.every((item) => !item.deadline), 403, 'You cannot set deadlines.');
      if (action === 'import') requireCondition(source.every((item) => validDate(managesDeadlines ? item.deadline : item.parsedDeadline)), 400, 'Each imported theme needs a valid weekly deadline.');
      const rows = source.map((item) => newTheme(item, configuration.boards));
      const first = rows[0];
      requireCondition(rows.every((row) => row.board === first.board && row.period === first.period), 400, 'Publish one activity and reporting month per batch.');
      first.id = publicationId;
      const people = (await directory(tx, scope)).filter((person) => person.preferences.newThemes !== false);
      const amount = rows.length;
      const publication = { board: first.board, period: first.period, title: `New ${first.module} ${amount === 1 ? 'Theme' : 'Themes'} Available` };
      const month = reportingMonth.format(new Date(`${first.period}-01T00:00:00Z`));
      const message = `${amount} new ${amount === 1 ? 'theme has' : 'themes have'} been added for ${month}. Explore the latest themes and choose your next creative assignment.`;
      await tx.insert(assignments).values(rows.map((row) => ({ scope, id: row.id, record: row })));
      await tx.insert(activity).values(rows.map((row) => ({ id: randomUUID(), scope, actor: user.id, name: user.name, action,
        detail: { text: action === 'import' ? 'imported the theme' : 'created the theme', before: null, after: row,
          assignment: row.id, theme: row.theme, board: row.board, period: row.period } })));
      for (let index = 0; index < people.length; index += 100) {
        await tx.insert(notifications).values(people.slice(index, index + 100).map((person) => ({
          id: stableId('theme-publication-notice', publicationId, person.id), scope, userId: person.id,
          assignment: publicationId, kind: 'newTheme', message, publication,
        })));
      }
      return publicationId;
    }
    const [stored] = await tx.select().from(assignments).where(assignmentKey(scope, String(input.id || ''))).for('update');
    requireCondition(stored && !stored.deleted, 404, 'Assignment not found.');
    const people = ['assign', 'cancel', 'submit'].includes(action) || (action === 'review' && input.requirement === 'second') ? await directory(tx, scope) : [];
    const result = changeAssignment(user, stored.record, input, people);
    await tx.update(assignments).set({ record: result.row, deleted: result.deleted }).where(assignmentKey(scope, stored.id));
    await audit(tx, scope, user, action, result.text, result.previous, result.deleted ? null : result.row, result.row);
    if (result.kind) await notify(tx, scope, result.recipients, result.row, result.kind, result.kind === 'secondApproval' ?
      'Awaiting Second Approval. Please review the artwork.' : result.text.charAt(0).toUpperCase() + result.text.slice(1) + '.');
    return stored.id;
  });
}
