import { test } from '@japa/runner';
import { assert } from 'chai';
import type Stripe from 'stripe';
import { portalDowngradeProblems } from '#services/stripe_portal';

type Update = Stripe.BillingPortal.Configuration.Features.SubscriptionUpdate;

function portal(update: Partial<Update>) {
  return {
    features: {
      subscription_update: {
        enabled: true,
        proration_behavior: 'none',
        schedule_at_period_end: { conditions: [] },
        ...update,
      } as Update,
    } as Stripe.BillingPortal.Configuration.Features,
  };
}

test.group('stripe portal settings', () => {
  test('immediate plan changes without prorations are safe', () => {
    assert.deepEqual(portalDowngradeProblems(portal({})), []);
  });

  test('prorations on plan changes are reported', () => {
    for (const behavior of ['create_prorations', 'always_invoice'] as const) {
      const problems = portalDowngradeProblems(portal({ proration_behavior: behavior }));

      assert.lengthOf(problems, 1);
      assert.include(problems[0], behavior);
    }
  });

  test('downgrades scheduled at the period end are reported', () => {
    const problems = portalDowngradeProblems(
      portal({ schedule_at_period_end: { conditions: [{ type: 'decreasing_item_amount' }] } })
    );

    assert.lengthOf(problems, 1);
    assert.include(problems[0], 'decreasing_item_amount');
  });

  test('a portal that cannot change plans is safe', () => {
    assert.deepEqual(
      portalDowngradeProblems(portal({ enabled: false, proration_behavior: 'create_prorations' })),
      []
    );
  });
});
