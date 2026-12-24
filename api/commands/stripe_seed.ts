import { BaseCommand, flags } from '@adonisjs/core/ace';
import type { CommandOptions } from '@adonisjs/core/types/ace';
// type-only: erased at runtime, so the command still lazy-loads its deps
import type { stripe } from '#services/stripe';

/**
 * Gives an account an active subscription to a plan, in Stripe's test
 * mode.
 *
 * Every step creates only what is missing,
 * so the command can run again after a database reset.
 *
 * The prices come from `PLANS`, because any other price gives no plan.
 */

export default class StripeSeed extends BaseCommand {
  static commandName = 'stripe:seed';
  static description =
    'Give an account an active test subscription to a plan. Without --account, list the accounts';

  static options: CommandOptions = {
    startApp: true,
    allowUnknownFlags: false,
    staysAlive: false,
  };

  @flags.string({
    description: 'Account id to give an active subscription (paid with the pm_card_visa test card)',
  })
  declare account?: string;

  @flags.string({ description: 'Plan key: base, essentials, pro, or vast', default: 'base' })
  declare plan: string;

  @flags.string({ description: 'Billing interval: month or year', default: 'month' })
  declare interval: string;

  async run() {
    const { stripe } = await import('#services/stripe');
    const { default: env } = await import('#start/env');
    const { PLANS, isBillingInterval, planForKey } = await import('#services/plans');

    assertTestMode(env.get('STRIPE_SECRET_KEY'));

    if (!this.account) {
      await this.printAccounts();
      return;
    }

    const plan = planForKey(this.plan);

    if (!plan) {
      throw new Error(
        `Unknown plan "${this.plan}". Plans: ${PLANS.map(({ key }) => key).join(', ')}`
      );
    }

    if (!isBillingInterval(this.interval)) {
      throw new Error(`Unknown interval "${this.interval}". Intervals: month, year`);
    }

    const price = plan.prices[this.interval];

    await assertPriceExists(stripe, price.id);
    await this.subscribeAccount(this.account, price.id);
  }

  async printAccounts() {
    const { default: Account } = await import('#models/account');

    const accounts = await Account.query().orderBy('created_at').limit(20);

    this.logger.info('');
    this.logger.info('To give an account an active subscription, pass --account=<id>:');
    for (const account of accounts) {
      this.logger.info(
        `  ${account.id}  ${account.name}  (subscription: ${account.stripeSubscriptionStatus ?? 'none'})`
      );
    }
  }

  async subscribeAccount(accountId: string, priceId: string) {
    const { stripe } = await import('#services/stripe');
    const { default: Account } = await import('#models/account');
    const { planFor } = await import('#services/plans');
    const { getOrCreateStripeCustomerIdForAccount, syncStripeDataToAccount } = await import(
      '#services/stripe_sync'
    );

    const requested = await Account.find(accountId);
    if (!requested) {
      this.logger.error(`Account ${accountId} not found`);
      this.exitCode = 1;
      return;
    }

    /** An additional account gets its plan from its owner's personal account. */
    const account = await requested.billingAccount();

    // Same code path the checkout flow uses.
    const customerId = await getOrCreateStripeCustomerIdForAccount({
      account,
      userId: account.admin_id,
    });
    this.logger.info(`Customer: ${customerId}`);

    const paymentMethodId = await ensureDefaultPaymentMethod(stripe, customerId);
    this.logger.info(`Payment method: ${paymentMethodId}`);

    const subscription = await ensureSubscription(stripe, {
      customerId,
      priceId,
      paymentMethodId,
    });
    this.logger.info(`Subscription: ${subscription.id} (${subscription.status})`);

    await syncStripeDataToAccount(account);
    this.logger.success(
      `Synced. Account ${account.id} is on the "${planFor(account).name}" plan (${account.stripeSubscriptionStatus})`
    );
  }
}

type StripeClient = typeof stripe;

/**
 * Refuse to run against live mode. Test keys start with sk_test_ / rk_test_.
 */
function assertTestMode(secretKey: string) {
  if (!/^(sk|rk)_test_/.test(secretKey)) {
    throw new Error('stripe:seed only runs with a test/sandbox STRIPE_SECRET_KEY (sk_test_...)');
  }
}

async function assertPriceExists(stripe: StripeClient, priceId: string) {
  try {
    await stripe.prices.retrieve(priceId);
  } catch (error) {
    if ((error as { code?: string }).code !== 'resource_missing') throw error;

    throw new Error(
      `The Stripe account of STRIPE_SECRET_KEY has no price ${priceId}. ` +
        'Use a test key of the nvp.gg account, or see "Use your own Stripe account" in docs/stripe.md.'
    );
  }
}

async function ensureDefaultPaymentMethod(stripe: StripeClient, customerId: string) {
  const customer = await stripe.customers.retrieve(customerId);

  if (!customer.deleted) {
    const current = customer.invoice_settings.default_payment_method;
    if (typeof current === 'string') return current;
    if (current) return current.id;
  }

  // Test-mode token; each attach mints a fresh pm_... id.
  const paymentMethod = await stripe.paymentMethods.attach('pm_card_visa', {
    customer: customerId,
  });

  await stripe.customers.update(customerId, {
    invoice_settings: { default_payment_method: paymentMethod.id },
  });

  return paymentMethod.id;
}

async function ensureSubscription(
  stripe: StripeClient,
  params: { customerId: string; priceId: string; paymentMethodId: string }
) {
  const { customerId, priceId, paymentMethodId } = params;

  const existing = await stripe.subscriptions.list({
    customer: customerId,
    status: 'active',
    price: priceId,
    limit: 1,
  });

  if (existing.data[0]) return existing.data[0];

  return await stripe.subscriptions.create({
    customer: customerId,
    items: [{ price: priceId }],
    default_payment_method: paymentMethodId,
  });
}
