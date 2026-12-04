import { lt } from 'drizzle-orm';
import { database, sessions } from '../lib/db.js';
import { removeExpiredUploads } from '../lib/media.js';
import { deadlineReminders, deliverPush } from '../lib/push.js';

export default async () => {
  await deadlineReminders('production');
  const tasks = await Promise.allSettled([
    deliverPush('production'), removeExpiredUploads(), database().delete(sessions).where(lt(sessions.expires, new Date().toISOString())),
  ]);
  return new Response(null, { status: tasks.some((task) => task.status === 'rejected') ? 503 : 204 });
};

export const config = { schedule: '*/10 * * * *' };
