import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema';
import { config } from '../config';

export const pool = new pg.Pool({
  connectionString: config.DATABASE_URL,
  max: config.DATABASE_POOL_MAX,
  idleTimeoutMillis: 30_000,
  statement_timeout: 10_000,
});
export const db = drizzle(pool, { schema });
export type DB = typeof db;
export { schema };
