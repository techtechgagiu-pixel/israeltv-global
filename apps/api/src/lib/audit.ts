import { clientIp } from './geo';
import type { FastifyRequest } from 'fastify';
import { db, schema } from '../db/client';

export async function audit(req: FastifyRequest | null, action: string, target?: { type: string; id: string }, meta: Record<string, unknown> = {}) {
  await db.insert(schema.auditLogs).values({
    actorId: req?.user?.id ?? null,
    action,
    targetType: target?.type ?? null,
    targetId: target?.id ?? null,
    meta,
    ip: req ? clientIp(req) : null,
  });
}
