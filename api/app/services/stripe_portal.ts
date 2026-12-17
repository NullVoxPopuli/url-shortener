import type Stripe from 'stripe';

type PortalConfiguration = Pick<Stripe.BillingPortal.Configuration, 'features'>;

/**
 * The downgrade grace in stripe_sync.ts gives the higher plan until the
 * end of the paid period. That is fair only if the portal applies a
 * downgrade at once and gives no credit for the unused time.
 *
 * Returns the settings that break that, empty when the portal is safe.
 */
export function portalDowngradeProblems(configuration: PortalConfiguration): string[] {
  const update = configuration.features.subscription_update;

  if (!update.enabled) return [];

  const problems: string[] = [];

  if (update.proration_behavior !== 'none') {
    problems.push(
      `Plan changes use proration_behavior "${update.proration_behavior}". ` +
        'A downgrade then credits the unused time, and the grace also keeps the higher plan. ' +
        'Set it to "none".'
    );
  }

  const scheduled = update.schedule_at_period_end?.conditions ?? [];

  if (scheduled.some((condition) => condition.type === 'decreasing_item_amount')) {
    problems.push(
      'Downgrades are scheduled at the period end. ' +
        'The grace then starts when the paid period ends and keeps the higher plan for one more period. ' +
        'Remove the "decreasing_item_amount" condition.'
    );
  }

  return problems;
}
