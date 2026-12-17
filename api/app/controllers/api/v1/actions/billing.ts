import type { HttpContext } from '@adonisjs/core/http';
import env, { APP_ORIGIN } from '#start/env';
import { notAuthorized, notFound } from '#exceptions/api_errors';
import { JsonApiException } from '@evoactivity/jsonapi-adonis';
import User from '#models/user';
import { accountContext } from '#services/account_context';
import { stripe } from '#services/stripe';
import { getOrCreateStripeCustomerIdForAccount } from '#services/stripe_sync';
import { editQuotaForAccount, quotaForAccount } from '#services/link_quota';
import {
  PLANS,
  billingIntervalFor,
  isBillingInterval,
  pendingDowngradeFor,
  planForKey,
} from '#services/plans';
import { overagesFor } from '#services/downgrade_overages';

/**
 * Shared prologue for the billing actions. Failures throw and render
 * as JSON:API error documents in the action wrapper.
 */
async function accountForRequest(context: HttpContext, options?: { admin?: boolean }) {
  const { auth } = context;

  /**
   * Billing is session-only: API keys are scoped to links and cannot
   * see or change billing.
   */
  const user = await auth.use('web').authenticate();

  const account = await accountContext(context, user);
  if (!account) {
    throw notFound('Account', String(context.request.input('accountId')));
  }

  /**
   * The owner's personal account pays for every account the owner
   * owns, so only the owner can manage it.
   */
  const billing = await account.billingAccount();
  const canManageBilling = billing.admin_id === user.id;

  if (options?.admin && !canManageBilling) {
    throw notAuthorized('Only the account owner can manage billing');
  }

  return { user, account, billing, canManageBilling };
}

export async function billingCheckout(context: HttpContext) {
  const { user, account, billing } = await accountForRequest(context, { admin: true });
  const plan = planForKey(context.request.input('plan')) ?? PLANS[0];
  const requestedInterval = context.request.input('interval', 'month');

  if (!isBillingInterval(requestedInterval)) {
    throw new JsonApiException(
      { title: 'Unknown billing interval', detail: 'interval must be "month" or "year"' },
      { status: 422 }
    );
  }

  const priceId = plan.prices[requestedInterval].id;
  const accountShortId = account.id.split('-')[0]!;
  const returnUrl = `${APP_ORIGIN}/${accountShortId}`;

  if (billing.hasActiveSubscription) {
    throw new JsonApiException(
      {
        title: 'Subscription already active',
        detail:
          'This account already has an active subscription. Use the billing portal to manage it.',
      },
      { status: 409 }
    );
  }

  // The success handler redirects to `return_to` after syncing; without it
  // the user would land on the cancel URL after paying.
  const successUrl = new URL(env.get('STRIPE_SUCCESS_URL'));
  if (!successUrl.searchParams.has('return_to')) {
    successUrl.searchParams.set('return_to', returnUrl);
  }

  const customerId = await getOrCreateStripeCustomerIdForAccount({
    account: billing,
    userId: user.id,
  });

  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    customer: customerId,
    line_items: [{ price: priceId, quantity: 1 }],
    success_url: successUrl.toString(),
    cancel_url: returnUrl,
    // Helps you correlate sessions to your own data when debugging.
    client_reference_id: billing.id,
    metadata: {
      accountId: billing.id,
    },
  });

  return {
    data: {
      type: 'stripe-checkout-session',
      attributes: {
        id: session.id,
        url: session.url,
      },
    },
  };
}

export async function billingStatus(context: HttpContext) {
  const { account, billing, canManageBilling } = await accountForRequest(context);
  const [quota, edits, owner] = await Promise.all([
    quotaForAccount(account),
    editQuotaForAccount(account),
    User.find(billing.admin_id),
  ]);
  const downgrade = pendingDowngradeFor(billing);
  const pendingDowngrade = downgrade
    ? { ...downgrade, overages: await overagesFor(account, downgrade.plan) }
    : null;

  return {
    data: {
      type: 'billing-status',
      id: account.id,
      attributes: {
        isInternal: billing.isInternal,
        hasActiveSubscription: billing.hasActiveSubscription,
        /**
         * False for a teammate: the owner's subscription pays for the
         * account, and only the owner can change it.
         */
        canManageBilling,
        /**
         * The person whose plan covers the account. Teammates ask them
         * about billing and usage.
         */
        owner: { name: owner?.name ?? null },
        stripe: {
          customerId: canManageBilling ? billing.stripeCustomerId : null,
          subscriptionId: canManageBilling ? billing.stripeSubscriptionId : null,
          subscriptionStatus: billing.stripeSubscriptionStatus,
          priceId: billing.stripePriceId,
          interval: billingIntervalFor(billing),
          currentPeriodStart: billing.stripeCurrentPeriodStart,
          currentPeriodEnd: billing.stripeCurrentPeriodEnd,
          cancelAtPeriodEnd: billing.stripeCancelAtPeriodEnd,
          downgradedFromPriceId: billing.stripeDowngradedFromPriceId,
          downgradedUntil: billing.stripeDowngradedUntil,
        },
        /**
         * A downgrade in progress: `plan` stays until `at`, then the
         * account drops to `pendingDowngrade.plan`. `overages` lists
         * what the account uses today beyond that plan's limits.
         */
        pendingDowngrade,
        plan: quota.plan,
        usage: {
          used: quota.used,
          remaining: quota.remaining,
          periodStart: quota.periodStart,
          periodEnd: quota.periodEnd,
          editsUsed: edits.used,
          editsRemaining: edits.remaining,
        },
        paymentMethod: canManageBilling
          ? { brand: billing.stripePaymentMethodBrand, last4: billing.stripePaymentMethodLast4 }
          : { brand: null, last4: null },
        lastSyncedAt: billing.stripeLastSyncedAt?.toISO() ?? null,
      },
    },
  };
}

export async function billingPortal(context: HttpContext) {
  const { user, account, billing } = await accountForRequest(context, { admin: true });

  const customerId = await getOrCreateStripeCustomerIdForAccount({
    account: billing,
    userId: user.id,
  });

  const accountShortId = account.id.split('-')[0]!;
  const returnUrl = `${APP_ORIGIN}/${accountShortId}`;

  // Come back through the success handler, like checkout does: it syncs
  // the subscription before the dashboard renders, so a cancellation or
  // a plan change made in the portal shows without waiting on webhooks.
  const syncUrl = new URL(env.get('STRIPE_SUCCESS_URL'));
  syncUrl.searchParams.set('return_to', returnUrl);

  const session = await stripe.billingPortal.sessions.create({
    customer: customerId,
    return_url: syncUrl.toString(),
  });

  return {
    data: {
      type: 'stripe-portal-session',
      attributes: {
        url: session.url,
      },
    },
  };
}
