import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

// SQLite (Cloudflare D1) version of the Design Hub schema. Same tables and columns as the Netlify Postgres version.
const now = () => new Date().toISOString();
const json = (name) => text(name, { mode: 'json' });
const bool = (name) => integer(name, { mode: 'boolean' });
const date = (name) => text(name);

export const settings = sqliteTable('hub_settings', {
  scope: text('scope').primaryKey(), form: text('form').notNull().default(''), boards: json('boards').notNull().$defaultFn(() => []),
});

export const users = sqliteTable('hub_users', {
  scope: text('scope').notNull(), id: text('id').notNull(), name: text('name').notNull(), avatar: text('avatar').notNull(),
  discordDisplayName: text('discord_display_name'), preferredName: text('preferred_name'),
  applicationRole: text('application_role'),
  roles: json('roles').notNull().$defaultFn(() => []), member: bool('member').notNull().default(true),
  permissions: json('permissions'), preferences: json('preferences').notNull().$defaultFn(() => ({})),
}, (table) => [primaryKey({ columns: [table.scope, table.id] })]);

export const sessions = sqliteTable('hub_sessions', {
  id: text('id').primaryKey(), scope: text('scope').notNull(), userId: text('user_id').notNull(),
  grant: text('grant').notNull(), checked: date('checked').notNull(), expires: date('expires').notNull(),
}, (table) => [index('hub_sessions_expires').on(table.expires)]);

export const assignments = sqliteTable('hub_assignments', {
  scope: text('scope').notNull(), id: text('id').notNull(), record: json('record').notNull(), deleted: bool('deleted').notNull().default(false),
}, (table) => [primaryKey({ columns: [table.scope, table.id] })]);

export const activity = sqliteTable('hub_activity', {
  id: text('id').primaryKey(), scope: text('scope').notNull(), actor: text('actor').notNull(), name: text('name').notNull(),
  at: date('at').notNull().$defaultFn(now), action: text('action').notNull(), detail: json('detail').notNull(),
}, (table) => [index('hub_activity_scope_at').on(table.scope, table.at)]);

export const notifications = sqliteTable('hub_notifications', {
  id: text('id').primaryKey(), scope: text('scope').notNull(), userId: text('user_id').notNull(),
  assignment: text('assignment').notNull(), kind: text('kind').notNull(), message: text('message').notNull(),
  publication: json('publication'),
  at: date('at').notNull().$defaultFn(now), seen: bool('seen').notNull().default(false),
  pushed: bool('pushed').notNull().default(false),
}, (table) => [index('hub_notifications_scope_user').on(table.scope, table.userId, table.at)]);

export const uploads = sqliteTable('hub_uploads', {
  id: text('id').primaryKey(), scope: text('scope').notNull(), sender: text('sender').notNull(), assignment: text('assignment').notNull(),
  expires: date('expires').notNull(),
}, (table) => [index('hub_uploads_expires').on(table.expires)]);

export const subscriptions = sqliteTable('hub_subscriptions', {
  id: text('id').primaryKey(), scope: text('scope').notNull(), userId: text('user_id').notNull(), subscription: json('subscription').notNull(),
}, (table) => [index('hub_subscriptions_scope_user').on(table.scope, table.userId)]);

export const announcements = sqliteTable('hub_announcements', {
  scope: text('scope').notNull(), id: text('id').notNull(), title: text('title').notNull(), content: text('content').notNull(),
  category: text('category').notNull().default('General'), authorId: text('author_id').notNull(), authorName: text('author_name').notNull(),
  pinned: bool('pinned').notNull().default(false), archived: bool('archived').notNull().default(false),
  createdAt: date('created_at').notNull().$defaultFn(now), updatedAt: date('updated_at').notNull().$defaultFn(now),
}, (table) => [primaryKey({ columns: [table.scope, table.id] }), index('hub_announcements_scope_at').on(table.scope, table.createdAt)]);

// Volunteer Hub documents (parties, requests, announcements, profile photos…), one row per document.
export const vhDocs = sqliteTable('vh_docs', {
  collection: text('collection').notNull(), id: text('id').notNull(), data: json('data').notNull(), updated: integer('updated').notNull(),
}, (table) => [primaryKey({ columns: [table.collection, table.id] })]);
