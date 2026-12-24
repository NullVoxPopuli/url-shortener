import { test } from '@japa/runner';
import { assert } from 'chai';
import {
  PLANS,
  billingIntervalFor,
  intervalForPriceId,
  pendingDowngradeFor,
  planFor,
  planForPriceId,
} from '#services/plans';

const VAST = PLANS[3];

test.group('plans', () => {
  test('every price id is unique across plans and intervals', () => {
    const ids = PLANS.flatMap((plan) => [plan.prices.month.id, plan.prices.year.id]);

    assert.strictEqual(new Set(ids).size, ids.length);
  });

  test('a monthly or a yearly price id resolves to its plan', () => {
    assert.strictEqual(planForPriceId(VAST.prices.month.id)?.key, 'vast');
    assert.strictEqual(planForPriceId(VAST.prices.year.id)?.key, 'vast');
    assert.isNull(planForPriceId('price_unknown'));
    assert.isNull(planForPriceId(null));
  });

  test('the interval comes from the price id', () => {
    assert.strictEqual(intervalForPriceId(VAST, VAST.prices.month.id), 'month');
    assert.strictEqual(intervalForPriceId(VAST, VAST.prices.year.id), 'year');
    assert.isNull(intervalForPriceId(VAST, PLANS[0].prices.month.id));
  });

  test('an account on a yearly price is on the plan, billed yearly', () => {
    const account = {
      isInternal: false,
      stripeSubscriptionStatus: 'active',
      stripePriceId: VAST.prices.year.id,
    };

    assert.strictEqual(planFor(account).key, 'vast');
    assert.strictEqual(billingIntervalFor(account), 'year');
  });

  test('only an active subscription gives its plan', () => {
    const planWith = (stripeSubscriptionStatus: string | null) =>
      planFor({
        isInternal: false,
        stripeSubscriptionStatus,
        stripePriceId: PLANS[2].prices.month.id,
        stripeDowngradedFromPriceId: VAST.prices.month.id,
        stripeDowngradedUntil: 0,
      }).key;

    for (const status of ['active', 'trialing', 'past_due']) {
      assert.strictEqual(planWith(status), 'pro', status);
    }

    for (const status of [
      'canceled',
      'unpaid',
      'incomplete',
      'incomplete_expired',
      'paused',
      'a_new_status',
      null,
    ]) {
      assert.strictEqual(planWith(status), 'none', String(status));
    }
  });

  test('a cancellation ends the downgrade grace', () => {
    const now = 1_000_000;
    const account = {
      isInternal: false,
      stripeSubscriptionStatus: 'canceled',
      stripePriceId: PLANS[0].prices.month.id,
      stripeDowngradedFromPriceId: PLANS[2].prices.month.id,
      stripeDowngradedUntil: now + 100,
    };

    assert.strictEqual(planFor(account, now).key, 'none');
    assert.isNull(pendingDowngradeFor(account, now));
  });

  test('accounts without a paid price have no interval', () => {
    assert.isNull(
      billingIntervalFor({ isInternal: true, stripeSubscriptionStatus: null, stripePriceId: null })
    );
    assert.isNull(
      billingIntervalFor({ isInternal: false, stripeSubscriptionStatus: null, stripePriceId: null })
    );
  });

  test('planFor honors the downgrade grace until its date', () => {
    const now = 1_000_000;
    const account = {
      isInternal: false,
      stripeSubscriptionStatus: 'active',
      stripePriceId: PLANS[0].prices.month.id,
      stripeDowngradedFromPriceId: PLANS[2].prices.month.id,
      stripeDowngradedUntil: now + 100,
    };

    assert.strictEqual(planFor(account, now).key, 'pro');
    assert.deepEqual(pendingDowngradeFor(account, now), { plan: PLANS[0], at: now + 100 });

    assert.strictEqual(planFor(account, now + 100).key, 'base');
    assert.isNull(pendingDowngradeFor(account, now + 100));
  });

  test('no pending downgrade without a grace, or on a free account', () => {
    assert.isNull(
      pendingDowngradeFor({
        isInternal: false,
        stripeSubscriptionStatus: 'active',
        stripePriceId: PLANS[2].prices.month.id,
      })
    );
    assert.isNull(
      pendingDowngradeFor({
        isInternal: true,
        stripeSubscriptionStatus: 'active',
        stripePriceId: null,
        stripeDowngradedFromPriceId: PLANS[2].prices.month.id,
        stripeDowngradedUntil: Number.MAX_SAFE_INTEGER,
      })
    );
  });
});
