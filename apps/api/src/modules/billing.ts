import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import Stripe from 'stripe';
import { and, desc, eq } from 'drizzle-orm';
import { checkoutInput, type PlanCode } from '@israeltv/shared';
import { db, schema } from '../db/client';
import { config } from '../config';
import { requireUser } from '../plugins/auth';
import { HttpError, badRequest } from '../lib/errors';
import { audit } from '../lib/audit';
import { logger } from '../lib/logger';
import { invalidate } from '../lib/redis';

let stripeClient: Stripe | null = null;
export function stripe(): Stripe {
  if (!config.STRIPE_SECRET_KEY) throw new HttpError(503, 'billing_not_configured', 'Stripe is not configured (set STRIPE_SECRET_KEY to a sk_test_ key)');
  stripeClient ??= new Stripe(config.STRIPE_SECRET_KEY, { appInfo: { name: 'IsraelTV Global', version: '0.1.0' } });
  return stripeClient;
}

async function ensureCustomer(userId: string): Promise<string> {
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, userId));
  if (!u) throw new HttpError(404, 'not_found');
  if (u.stripeCustomerId) return u.stripeCustomerId;
  const c = await stripe().customers.create({ email: u.email, name: u.displayName, metadata: { userId: u.id } });
  await db.update(schema.users).set({ stripeCustomerId: c.id }).where(eq(schema.users.id, u.id));
  return c.id;
}

const ts = (n?: number | null) => (n ? new Date(n * 1000) : null);

export async function upsertSubscriptionFromStripe(sub: Stripe.Subscription) {
  const userId = sub.metadata?.userId;
  if (!userId) { logger.warn({ sub: sub.id }, 'subscription without userId metadata'); return; }
  const plan = (sub.metadata?.plan ?? 'premium') as PlanCode;
  const item = sub.items?.data?.[0];
  const periodEnd = (item as unknown as { current_period_end?: number })?.current_period_end ?? (sub as unknown as { current_period_end?: number }).current_period_end;
  const values = {
    userId, planCode: plan, status: sub.status, currency: (sub.currency?.toUpperCase() ?? null) as 'EUR' | 'RON' | 'ILS' | null,
    interval: item?.price?.recurring?.interval ?? null, stripeSubscriptionId: sub.id,
    currentPeriodEnd: ts(periodEnd), cancelAtPeriodEnd: sub.cancel_at_period_end, updatedAt: new Date(),
  };
  await db.insert(schema.subscriptions).values(values).onConflictDoUpdate({ target: schema.subscriptions.stripeSubscriptionId, set: values });
  await invalidate('channels:');
}

export async function handleStripeEvent(event: Stripe.Event) {
  const inserted = await db.insert(schema.webhookEvents).values({ id: event.id, provider: 'stripe', type: event.type }).onConflictDoNothing().returning();
  if (!inserted.length) return { duplicate: true };
  switch (event.type) {
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
      await upsertSubscriptionFromStripe(event.data.object as Stripe.Subscription);
      break;
    case 'checkout.session.completed': {
      const s = event.data.object as Stripe.Checkout.Session;
      if (s.subscription && typeof s.subscription === 'string' && config.STRIPE_SECRET_KEY) {
        await upsertSubscriptionFromStripe(await stripe().subscriptions.retrieve(s.subscription));
      }
      break;
    }
    case 'invoice.paid':
    case 'invoice.payment_failed':
    case 'invoice.finalized': {
      const inv = event.data.object as Stripe.Invoice;
      const [u] = inv.customer ? await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.stripeCustomerId, String(inv.customer))) : [];
      const v = { id: inv.id!, userId: u?.id ?? null, amountMinor: inv.amount_due ?? 0, currency: inv.currency ?? 'eur', status: inv.status ?? 'unknown', hostedUrl: inv.hosted_invoice_url ?? null, pdfUrl: inv.invoice_pdf ?? null };
      await db.insert(schema.invoices).values(v).onConflictDoUpdate({ target: schema.invoices.id, set: { status: v.status, hostedUrl: v.hostedUrl, pdfUrl: v.pdfUrl, amountMinor: v.amountMinor } });
      break;
    }
    default:
      break;
  }
  return { duplicate: false };
}

export default async function billingRoutes(fastify: FastifyInstance) {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  app.get('/v1/billing/config', { schema: { tags: ['billing'] } }, async () => ({
    enabled: !!config.STRIPE_SECRET_KEY,
    mode: config.STRIPE_SECRET_KEY?.startsWith('sk_live_') ? 'live' : config.STRIPE_SECRET_KEY ? 'test' : 'disabled',
  }));

  app.get('/v1/billing/subscription', { schema: { tags: ['billing'] } }, async (req) => {
    const u = requireUser(req);
    const [sub] = await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.userId, u.id)).orderBy(desc(schema.subscriptions.updatedAt)).limit(1);
    const inv = await db.select().from(schema.invoices).where(eq(schema.invoices.userId, u.id)).orderBy(desc(schema.invoices.createdAt)).limit(24);
    return { subscription: sub ?? null, invoices: inv };
  });

  app.post('/v1/billing/checkout', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } }, schema: { tags: ['billing'], body: checkoutInput } }, async (req) => {
    const u = requireUser(req);
    const { plan, currency, interval, coupon } = req.body;
    const [p] = await db.select().from(schema.plans).where(and(eq(schema.plans.code, plan), eq(schema.plans.isActive, true)));
    const [price] = await db.select().from(schema.planPrices).where(and(eq(schema.planPrices.planCode, plan), eq(schema.planPrices.currency, currency), eq(schema.planPrices.interval, interval)));
    if (!p || !price) throw badRequest('price_unavailable', 'no price configured for this plan/currency/interval');
    const customer = await ensureCustomer(u.id);
    let discounts: Stripe.Checkout.SessionCreateParams.Discount[] | undefined;
    if (coupon) {
      const promo = await stripe().promotionCodes.list({ code: coupon, active: true, limit: 1 });
      if (!promo.data[0]) throw badRequest('invalid_coupon');
      discounts = [{ promotion_code: promo.data[0].id }];
    }
    const session = await stripe().checkout.sessions.create({
      mode: 'subscription', customer,
      line_items: [price.stripePriceId
        ? { price: price.stripePriceId, quantity: 1 }
        : { quantity: 1, price_data: { currency: currency.toLowerCase(), unit_amount: price.amountMinor, recurring: { interval: interval as 'month' | 'year' }, product_data: { name: `IsraelTV Global ${p.name}` } } }],
      subscription_data: { metadata: { userId: u.id, plan }, ...(p.trialDays > 0 ? { trial_period_days: p.trialDays } : {}) },
      metadata: { userId: u.id, plan },
      ...(discounts ? { discounts } : { allow_promotion_codes: true }),
      success_url: `${config.APP_ORIGIN}/account/billing?status=success`,
      cancel_url: `${config.APP_ORIGIN}/account/billing?status=cancelled`,
    });
    await audit(req, 'billing.checkout_started', { type: 'user', id: u.id }, { plan, currency, interval });
    return { url: session.url };
  });

  app.post('/v1/billing/portal', { schema: { tags: ['billing'] } }, async (req) => {
    const u = requireUser(req);
    const s = await stripe().billingPortal.sessions.create({ customer: await ensureCustomer(u.id), return_url: `${config.APP_ORIGIN}/account/billing` });
    return { url: s.url };
  });

  app.post('/v1/billing/cancel', { schema: { tags: ['billing'] } }, async (req) => {
    const u = requireUser(req);
    const [sub] = await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.userId, u.id)).orderBy(desc(schema.subscriptions.updatedAt)).limit(1);
    if (!sub?.stripeSubscriptionId) throw badRequest('no_subscription');
    const updated = await stripe().subscriptions.update(sub.stripeSubscriptionId, { cancel_at_period_end: true });
    await upsertSubscriptionFromStripe(updated);
    await audit(req, 'billing.cancel', { type: 'subscription', id: sub.id });
    return { ok: true };
  });

  // Webhook lives in its own encapsulated context so it can receive the raw body for signature verification.
  await app.register(async (child) => {
    child.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_req, body, done) => done(null, body));
    child.post('/v1/billing/webhook', { config: { rateLimit: { max: 300, timeWindow: '1 minute' } }, schema: { tags: ['billing'], hide: false } }, async (req, reply) => {
      if (!config.STRIPE_WEBHOOK_SECRET) throw new HttpError(503, 'billing_not_configured');
      const sig = req.headers['stripe-signature'];
      if (typeof sig !== 'string') throw badRequest('missing_signature');
      let event: Stripe.Event;
      try {
        event = Stripe.webhooks.constructEvent(req.body as Buffer, sig, config.STRIPE_WEBHOOK_SECRET);
      } catch {
        throw badRequest('invalid_signature');
      }
      const r = await handleStripeEvent(event);
      return reply.send({ received: true, ...r });
    });
  });
}
