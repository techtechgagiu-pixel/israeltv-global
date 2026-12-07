import { buildApp } from './app';
import { config } from './config';
import { pool } from './db/client';
import { closeRedis } from './lib/redis';
import { closeEvents } from './modules/events';
import { startTelemetry } from './telemetry';

await startTelemetry();
// Single-instance hosting (e.g. free tiers without pre-deploy hooks or background workers).
if (config.RUN_MIGRATIONS_ON_START) {
  const { runMigrations } = await import('./db/migrate');
  const { seed } = await import('./db/seed');
  await runMigrations();
  await seed();
}
const stopJobs = config.RUN_JOBS_IN_API ? await (await import('./jobs/runner')).startJobs() : async () => undefined;
const app = await buildApp();
await app.listen({ port: config.PORT, host: config.HOST });
const shutdown = async () => { await stopJobs(); await app.close(); await closeEvents(); await closeRedis(); await pool.end(); process.exit(0); };
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
