import { drizzle } from 'drizzle-orm/d1';
import * as schema from '../schema.js';
import { runtime } from './env.js';
import MIGRATION from '../../migrations/0001_init.sql';

let client, clientFor, migrated;

// D1 has no interactive transactions. The Design Hub code checks everything before it writes,
// so running the callback directly keeps the same behaviour for a small volunteer team.
export const database = () => {
  const d1 = runtime().env.DB;
  if (client && clientFor === d1) return client;
  client = drizzle(d1, { schema });
  clientFor = d1;
  client.transaction = async (fn) => fn(client);
  return client;
};

// Creates the tables on first use, so nobody has to run database commands by hand.
export async function migrate() {
  if (migrated) return;
  const d1 = runtime().env.DB;
  const statements = MIGRATION.split(';').map((line) => line.trim()).filter(Boolean);
  await d1.batch(statements.map((statement) => d1.prepare(statement)));
  migrated = true;
}

export * from '../schema.js';
