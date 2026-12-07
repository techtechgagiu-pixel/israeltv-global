import { pool } from './db/client';
import { logger } from './lib/logger';
import { startJobs } from './jobs/runner';

const stopJobs = await startJobs().catch((e) => { logger.error(e); process.exit(1); });
const stop = async () => { await stopJobs(); await pool.end(); process.exit(0); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
