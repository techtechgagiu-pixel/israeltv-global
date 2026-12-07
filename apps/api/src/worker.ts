import { Worker } from 'bullmq';
import { and, eq, gt, isNull, lt } from 'drizzle-orm';
import { config } from './config';
import { db, pool, schema } from './db/client';
import { logger } from './lib/logger';
import { bullConnection, redis } from './lib/redis';
import { QUEUE, jobsQueue, type JobName } from './jobs/queues';
import { sweep } from './modules/health/engine';
import { generateDemoEpg, importEpgSource, pruneEpg } from './modules/epg/importer';

async function processReminders() {
  const soon = new Date(Date.now() + 5 * 60_000);
  const due = await db.select({ r: schema.reminders, p: schema.programmes }).from(schema.reminders)
    .innerJoin(schema.programmes, eq(schema.programmes.id, schema.reminders.programmeId))
    .where(and(isNull(schema.reminders.notifiedAt), lt(schema.programmes.startsAt, soon), gt(schema.programmes.endsAt, new Date())));
  for (const { r, p } of due) {
    await redis().publish('reminders', JSON.stringify({ profileId: r.profileId, programmeId: p.id, title: p.title, startsAt: p.startsAt }));
    await db.update(schema.reminders).set({ notifiedAt: new Date() }).where(eq(schema.reminders.id, r.id));
  }
  return due.length;
}

async function handle(name: JobName) {
  switch (name) {
    case 'health-sweep': return sweep();
    case 'epg-import-all': {
      const srcs = await db.select().from(schema.epgSources).where(eq(schema.epgSources.isEnabled, true));
      const out: Record<string, unknown> = {};
      for (const s of srcs) out[s.name] = await importEpgSource(s.id).catch((e: Error) => ({ error: e.message }));
      return out;
    }
    case 'epg-demo': return generateDemoEpg(7);
    case 'epg-prune': return pruneEpg();
    case 'reminders': return processReminders();
  }
}

async function main() {
  const q = jobsQueue();
  await q.upsertJobScheduler('health-sweep', { every: config.HEALTH_CHECK_INTERVAL_SEC * 1000 }, { name: 'health-sweep' });
  await q.upsertJobScheduler('epg-import-all', { every: config.EPG_REFRESH_INTERVAL_SEC * 1000 }, { name: 'epg-import-all' });
  await q.upsertJobScheduler('epg-demo', { every: 6 * 3600_000 }, { name: 'epg-demo' });
  await q.upsertJobScheduler('epg-prune', { every: 24 * 3600_000 }, { name: 'epg-prune' });
  await q.upsertJobScheduler('reminders', { every: 60_000 }, { name: 'reminders' });
  await q.add('health-sweep', {}, { removeOnComplete: 100, removeOnFail: 100 });
  await q.add('epg-demo', {}, { removeOnComplete: 100 });

  const worker = new Worker(QUEUE, async (job) => handle(job.name as JobName), { connection: bullConnection(), concurrency: 2 });
  worker.on('completed', (job, res) => logger.info({ job: job.name, res }, 'job completed'));
  worker.on('failed', (job, err) => logger.error({ job: job?.name, err }, 'job failed'));
  logger.info('worker started');
  const stop = async () => { await worker.close(); await q.close(); await pool.end(); process.exit(0); };
  process.on('SIGTERM', stop); process.on('SIGINT', stop);
}
main().catch((e) => { logger.error(e); process.exit(1); });
