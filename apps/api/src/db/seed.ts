import { eq, sql } from 'drizzle-orm';
import { db, pool, schema } from './client';
import { config } from '../config';
import { SEED_CHANNELS } from './seed-data/channels';
import { hashPassword } from '../modules/auth';
import { generateDemoEpg } from '../modules/epg/importer';
import { runMigrations } from './migrate';

export async function seed({ withAdmin = true } = {}) {
  await runMigrations();

  // Plans (prices in minor units). Editable later in Admin → Plans.
  const plans = [
    { code: 'free' as const, name: 'Free', features: ['public_channels', 'epg', 'favorites_local'], maxProfiles: 1, maxDevices: 2, maxMultiview: 1, trialDays: 0 },
    { code: 'premium' as const, name: 'Premium', features: ['no_own_ads', 'sync', 'multiview', 'reminders', 'premium_channels_if_licensed'], maxProfiles: 2, maxDevices: 3, maxMultiview: 4, trialDays: 7 },
    { code: 'family' as const, name: 'Family', features: ['everything_in_premium', 'profiles', 'parental_control'], maxProfiles: 5, maxDevices: 5, maxMultiview: 4, trialDays: 7 },
  ];
  for (const p of plans) await db.insert(schema.plans).values(p).onConflictDoNothing();
  const prices: Array<[('premium' | 'family'), 'EUR' | 'RON' | 'ILS', 'month' | 'year', number]> = [
    ['premium', 'EUR', 'month', 499], ['premium', 'EUR', 'year', 4990], ['premium', 'RON', 'month', 2499], ['premium', 'RON', 'year', 24990],
    ['premium', 'ILS', 'month', 1990], ['premium', 'ILS', 'year', 19900],
    ['family', 'EUR', 'month', 899], ['family', 'EUR', 'year', 8990], ['family', 'RON', 'month', 4499], ['family', 'RON', 'year', 44990],
    ['family', 'ILS', 'month', 3490], ['family', 'ILS', 'year', 34900],
  ];
  for (const [planCode, currency, interval, amountMinor] of prices) await db.insert(schema.planPrices).values({ planCode, currency, interval, amountMinor }).onConflictDoNothing();

  for (const [key, enabled, description] of [
    ['multiview', true, 'MultiView (Premium/Family)'], ['tv_mode', true, 'TV Mode / remote navigation'], ['ai_assistant', true, 'Support assistant (FAQ fallback without AI)'],
    ['catchup', false, 'Catch-up TV – only for licensed providers'], ['recordings', false, 'Cloud recordings – only for licensed providers'], ['chromecast', true, 'Google Cast button'],
  ] as const) await db.insert(schema.featureFlags).values({ key, enabled, description }).onConflictDoNothing();

  for (const c of SEED_CHANNELS) {
    const { sources, license, ...ch } = c;
    const [row] = await db.insert(schema.channels).values({ ...ch, names: ch.names ?? {}, description: ch.description ?? {} })
      .onConflictDoUpdate({ target: schema.channels.slug, set: { name: ch.name, names: ch.names ?? {}, description: ch.description ?? {}, researchNotes: ch.researchNotes ?? null, officialWebsite: ch.officialWebsite ?? null } })
      .returning();
    const existing = await db.select().from(schema.channelSources).where(eq(schema.channelSources.channelId, row!.id));
    for (const s of sources) {
      if (existing.some((e) => e.url === s.url)) continue;
      await db.insert(schema.channelSources).values({ ...s, channelId: row!.id });
    }
    if (license) {
      const lic = await db.select().from(schema.licenses).where(eq(schema.licenses.channelId, row!.id)).limit(1);
      if (!lic.length) await db.insert(schema.licenses).values({ channelId: row!.id, holder: license.holder, scope: license.scope, status: license.status, territories: license.territories ?? [], notes: license.notes ?? null });
    }
  }

  if (withAdmin) {
    const email = config.SEED_ADMIN_EMAIL.toLowerCase();
    const [ex] = await db.select().from(schema.users).where(sql`lower(${schema.users.email}) = ${email}`);
    if (!ex) {
      const [u] = await db.insert(schema.users).values({ email, displayName: 'Super Admin', role: 'super_admin', passwordHash: await hashPassword(config.SEED_ADMIN_PASSWORD), emailVerifiedAt: new Date(), locale: 'en' }).returning();
      await db.insert(schema.profiles).values({ userId: u!.id, name: 'Admin' });
    }
  }
  const n = await generateDemoEpg(7);
  return { channels: SEED_CHANNELS.length, demoProgrammes: n };
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  seed().then((r) => { console.log('seeded', r); return pool.end(); }).then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
}
