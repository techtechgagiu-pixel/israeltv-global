import { Queue } from 'bullmq';
import { bullConnection } from '../lib/redis';

export const QUEUE = 'israeltv-jobs';
let q: Queue | null = null;
export const jobsQueue = () => (q ??= new Queue(QUEUE, { connection: bullConnection() }));
export type JobName = 'health-sweep' | 'epg-import-all' | 'epg-demo' | 'epg-prune' | 'reminders';
