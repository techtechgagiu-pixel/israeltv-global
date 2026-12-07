import { buildApp } from './app';
import { config } from './config';
import { pool } from './db/client';
import { closeRedis } from './lib/redis';
import { closeEvents } from './modules/events';
import { startTelemetry } from './telemetry';

await startTelemetry();
const app = await buildApp();
await app.listen({ port: config.PORT, host: config.HOST });
const shutdown = async () => { await app.close(); await closeEvents(); await closeRedis(); await pool.end(); process.exit(0); };
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
