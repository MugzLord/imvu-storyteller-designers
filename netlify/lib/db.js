import { getDatabase } from '@netlify/database';
import { drizzle } from 'drizzle-orm/netlify-db';
import * as schema from '../../db/schema.ts';

let client;
export const database = () => client ??= drizzle({ client: getDatabase(), schema });
export * from '../../db/schema.ts';
