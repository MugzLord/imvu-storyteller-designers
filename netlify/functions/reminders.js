
import { and, eq, lt, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import {
  database,
  sessions,
  assignments,
  activity
} from '../lib/db.js';
import { removeExpiredUploads } from '../lib/media.js';
import { deadlineReminders, deliverPush } from '../lib/push.js';

async function completeApprovedAssignments(scope) {
  const db = database();
  const now = new Date().toISOString();
  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;

  await db.transaction(async (tx) => {
    const rows = await tx.select()
      .from(assignments)
      .where(and(
        eq(assignments.scope, scope),
        eq(assignments.deleted, false),
        sql`${assignments.record}->>'status' = 'Approved'`
      ))
      .for('update');

    for (const stored of rows) {
      const row = stored.record;

      if (!['dtod', 'shopping'].includes(row.board)) {
        continue;
      }

      const approvedAt = Date.parse(row.approvedAt || '');

      if (!Number.isFinite(approvedAt)) continue;
      if (approvedAt > cutoff) continue;

      const completed = {
        ...row,
        statusBeforeCompletion: 'Approved',
        status: 'Completed',
        completedAt: now,
        completedBy: 'system',
        completionReason:
          'Automatically completed seven days after final approval.'
      };

      await tx.update(assignments)
        .set({ record: completed })
        .where(and(
          eq(assignments.scope, scope),
          eq(assignments.id, stored.id)
        ));

      await tx.insert(activity).values({
        id: randomUUID(),
        scope,
        actor: 'system',
        name: 'System',
        action: 'complete',
        detail: {
          text: 'automatically completed the theme',
          before: row,
          after: completed,
          assignment: row.id,
          theme: row.theme,
          board: row.board,
          period: row.period
        }
      });
    }
  });
}

export default async () => {
  await completeApprovedAssignments('production');
  await deadlineReminders('production');

  const tasks = await Promise.allSettled([
    deliverPush('production'),
    removeExpiredUploads(),
    database().delete(sessions).where(
      lt(sessions.expires, new Date().toISOString())
    ),
  ]);

  return new Response(null, {
    status: tasks.some(
      (task) => task.status === 'rejected'
    ) ? 503 : 204
  });
};

export const config = {
  schedule: '*/10 * * * *'
};
