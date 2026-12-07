import { PLAN_CODES, PLAYABLE_RIGHTS, type HealthStatus, type PlanCode, type RightsStatus } from './enums';

export interface SourceAccessInput {
  rightsStatus: RightsStatus;
  isEnabled: boolean;
  allowedRegions: string[];
  blockedRegions: string[];
  requiresAuth: boolean;
}
export type AccessDecision =
  | { allowed: true }
  | { allowed: false; reason: 'not_licensed' | 'disabled' | 'region_restricted' | 'auth_required' | 'plan_required' };

/**
 * Decides whether a source may be handed to a viewer. This is the single
 * authority used by the API – it never tries to work around a restriction, it
 * only reports it.
 */
export function decideSourceAccess(
  src: SourceAccessInput,
  ctx: { country: string | null; authenticated: boolean },
): AccessDecision {
  if (!PLAYABLE_RIGHTS.includes(src.rightsStatus)) return { allowed: false, reason: 'not_licensed' };
  if (!src.isEnabled) return { allowed: false, reason: 'disabled' };
  const c = ctx.country?.toUpperCase() ?? null;
  if (c && src.blockedRegions.includes(c)) return { allowed: false, reason: 'region_restricted' };
  if (src.allowedRegions.length > 0 && (!c || !src.allowedRegions.includes(c))) return { allowed: false, reason: 'region_restricted' };
  if (src.requiresAuth && !ctx.authenticated) return { allowed: false, reason: 'auth_required' };
  return { allowed: true };
}

export const planRank = (p: PlanCode): number => PLAN_CODES.indexOf(p);
export const planAllows = (userPlan: PlanCode, required: PlanCode): boolean => planRank(userPlan) >= planRank(required);

/** Ordering used for failover: healthy first, then priority. */
const HEALTH_ORDER: Record<HealthStatus, number> = {
  online: 0, degraded: 1, unknown: 2, offline: 3, auth_required: 4, region_restricted: 5, license_required: 6,
};
export function orderSourcesForFailover<T extends { priority: number; health: HealthStatus }>(sources: T[]): T[] {
  return [...sources].sort((a, b) => HEALTH_ORDER[a.health] - HEALTH_ORDER[b.health] || a.priority - b.priority);
}
