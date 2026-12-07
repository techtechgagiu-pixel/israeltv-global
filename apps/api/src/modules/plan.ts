import { and, desc, eq, inArray } from 'drizzle-orm';
import type { PlanCode } from '@israeltv/shared';
import { db, schema } from '../db/client';

export async function userPlan(userId: string | null | undefined): Promise<PlanCode> {
  if (!userId) return 'free';
  const [sub] = await db.select().from(schema.subscriptions)
    .where(and(eq(schema.subscriptions.userId, userId), inArray(schema.subscriptions.status, ['active', 'trialing'])))
    .orderBy(desc(schema.subscriptions.updatedAt)).limit(1);
  if (!sub) return 'free';
  if (sub.currentPeriodEnd && sub.currentPeriodEnd.getTime() < Date.now() - 3 * 86400_000) return 'free';
  return sub.planCode;
}

export async function planLimits(code: PlanCode) {
  const [p] = await db.select().from(schema.plans).where(eq(schema.plans.code, code)).limit(1);
  return p ?? { code, maxProfiles: 1, maxDevices: 2, maxMultiview: 1, features: [], name: code, trialDays: 0, isActive: true };
}
