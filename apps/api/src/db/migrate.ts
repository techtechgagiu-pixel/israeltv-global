import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { db, pool } from './client';

export async function runMigrations(): Promise<void> {
  const here = path.dirname(fileURLToPath(import.meta.url));
  // works from src/db (tsx) and dist/ (bundled)
  const candidates = [path.resolve(here, '../../drizzle'), path.resolve(here, '../drizzle')];
  const { existsSync } = await import('node:fs');
  const folder = candidates.find((c) => existsSync(path.join(c, 'meta')));
  if (!folder) throw new Error('migrations folder not found');
  await migrate(db, { migrationsFolder: folder });
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  runMigrations()
    .then(() => { console.log('migrations applied'); return pool.end(); })
    .catch((e) => { console.error(e); process.exit(1); });
}
