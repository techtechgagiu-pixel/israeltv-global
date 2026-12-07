import { desc, eq, inArray, notInArray, and } from 'drizzle-orm';
import { db, schema } from '../db/client';

/**
 * Deterministic, explainable recommendations (works without AI):
 * score categories & languages from the profile's watch history + favorites,
 * then rank channels the profile hasn't watched recently. Respects parental rating.
 */
export async function recommendFor(profileId: string) {
  const [profile] = await db.select().from(schema.profiles).where(eq(schema.profiles.id, profileId));
  if (!profile) return [];
  const hist = await db.select({ h: schema.watchHistory, c: schema.channels }).from(schema.watchHistory)
    .innerJoin(schema.channels, eq(schema.channels.id, schema.watchHistory.channelId))
    .where(eq(schema.watchHistory.profileId, profileId)).orderBy(desc(schema.watchHistory.lastWatchedAt)).limit(50);
  const favs = await db.select({ c: schema.channels }).from(schema.favorites).innerJoin(schema.channels, eq(schema.channels.id, schema.favorites.channelId)).where(eq(schema.favorites.profileId, profileId));
  const catScore = new Map<string, number>();
  const langScore = new Map<string, number>();
  const bump = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
  for (const { h, c } of hist) { const w = 1 + Math.log1p(h.totalSeconds / 60); bump(catScore, c.category, w); c.languages.forEach((l) => bump(langScore, l, w)); }
  for (const { c } of favs) { bump(catScore, c.category, 3); c.languages.forEach((l) => bump(langScore, l, 2)); }
  const seen = [...hist.map((x) => x.c.id), ...favs.map((x) => x.c.id)];
  const conds = [eq(schema.channels.isActive, true)];
  if (seen.length) conds.push(notInArray(schema.channels.id, seen));
  const candidates = await db.select().from(schema.channels).where(and(...conds));
  const scored = candidates
    .filter((c) => c.parentalRating <= profile.maxParentalRating && (!profile.isKids || c.category === 'kids' || c.category === 'education' || c.category === 'music'))
    .map((c) => {
      const s = (catScore.get(c.category) ?? 0) * 2 + c.languages.reduce((a, l) => a + (langScore.get(l) ?? 0), 0) + (c.isFeatured ? 0.5 : 0);
      const why = catScore.has(c.category) ? `category:${c.category}` : c.isFeatured ? 'featured' : 'popular';
      return { channelId: c.id, slug: c.slug, score: Math.round(s * 100) / 100, reason: why };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 12);
  void inArray;
  return scored;
}
