import { boolean, index, jsonb, pgTable, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';

const date = (name: string) => timestamp(name, { withTimezone: true, mode: 'string' });

export const settings = pgTable('hub_settings', {
  scope: text().primaryKey(), form: text().notNull().default(''), boards: jsonb().notNull().default([]),
});

export const users = pgTable('hub_users', {
  scope: text().notNull(), id: text().notNull(), name: text().notNull(), avatar: text().notNull(),
  discordDisplayName: text('discord_display_name'), preferredName: text('preferred_name'),
  applicationRole: text('application_role', { enum: ['Designer', 'Reviewer', 'Viewer'] }),
  roles: jsonb().notNull().default([]), member: boolean().notNull().default(true),
  permissions: jsonb(), preferences: jsonb().notNull().default({}),
}, (table) => [primaryKey({ columns: [table.scope, table.id] })]);

export const sessions = pgTable('hub_sessions', {
  id: text().primaryKey(), scope: text().notNull(), userId: text('user_id').notNull(),
  grant: text().notNull(), checked: date('checked').notNull(), expires: date('expires').notNull(),
}, (table) => [index('hub_sessions_expires').on(table.expires)]);

export const assignments = pgTable('hub_assignments', {
  scope: text().notNull(), id: text().notNull(), record: jsonb().notNull(), deleted: boolean().notNull().default(false),
}, (table) => [primaryKey({ columns: [table.scope, table.id] })]);

export const activity = pgTable('hub_activity', {
  id: text().primaryKey(), scope: text().notNull(), actor: text().notNull(), name: text().notNull(),
  at: date('at').notNull().defaultNow(), action: text().notNull(), detail: jsonb().notNull(),
}, (table) => [index('hub_activity_scope_at').on(table.scope, table.at)]);

export const notifications = pgTable('hub_notifications', {
  id: text().primaryKey(), scope: text().notNull(), userId: text('user_id').notNull(),
  assignment: text().notNull(), kind: text().notNull(), message: text().notNull(),
  publication: jsonb(),
  at: date('at').notNull().defaultNow(), seen: boolean().notNull().default(false),
  pushed: boolean().notNull().default(false),
}, (table) => [index('hub_notifications_scope_user').on(table.scope, table.userId, table.at)]);

export const uploads = pgTable('hub_uploads', {
  id: text().primaryKey(), scope: text().notNull(), sender: text().notNull(), assignment: text().notNull(),
  expires: date('expires').notNull(),
}, (table) => [index('hub_uploads_expires').on(table.expires)]);

export const subscriptions = pgTable('hub_subscriptions', {
  id: text().primaryKey(), scope: text().notNull(), userId: text('user_id').notNull(), subscription: jsonb().notNull(),
}, (table) => [index('hub_subscriptions_scope_user').on(table.scope, table.userId)]);

export const announcements = pgTable('hub_announcements', {
  scope: text().notNull(),
  id: text().notNull(),
  title: text().notNull(),
  content: text().notNull(),
  category: text().notNull().default('General'),
  authorId: text('author_id').notNull(),
  authorName: text('author_name').notNull(),
  pinned: boolean().notNull().default(false),
  archived: boolean().notNull().default(false),
  createdAt: date('created_at').notNull().defaultNow(),
  updatedAt: date('updated_at').notNull().defaultNow(),
}, (table) => [
  primaryKey({ columns: [table.scope, table.id] }),
  index('hub_announcements_scope_at').on(
    table.scope, table.createdAt
  ),
]);
