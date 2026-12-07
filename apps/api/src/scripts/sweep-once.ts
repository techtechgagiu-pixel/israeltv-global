import { sweep } from '../modules/health/engine';
import { pool } from '../db/client';
import { closeRedis } from '../lib/redis';
const r = await sweep();
console.log(JSON.stringify(r));
await closeRedis(); await pool.end();
