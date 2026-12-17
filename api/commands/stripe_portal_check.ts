import { BaseCommand } from '@adonisjs/core/ace';
import type { CommandOptions } from '@adonisjs/core/types/ace';

/**
 * Billing portal sessions use the default portal configuration, which
 * lives in the Stripe dashboard. This reads it, so a dashboard change
 * that breaks the downgrade grace is found before a customer finds it.
 */
export default class StripePortalCheck extends BaseCommand {
  static commandName = 'stripe:portal-check';
  static description =
    'Check that the default Stripe billing portal settings fit the downgrade grace';

  static options: CommandOptions = {
    startApp: true,
    allowUnknownFlags: false,
    staysAlive: false,
  };

  async run() {
    const { stripe } = await import('#services/stripe');
    const { portalDowngradeProblems } = await import('#services/stripe_portal');

    const { data } = await stripe.billingPortal.configurations.list({ is_default: true, limit: 1 });
    const configuration = data[0];

    if (!configuration) {
      this.logger.error('This Stripe account has no default billing portal configuration.');
      this.exitCode = 1;

      return;
    }

    const problems = portalDowngradeProblems(configuration);

    if (problems.length === 0) {
      this.logger.success(`Portal configuration ${configuration.id} is safe for downgrades.`);

      return;
    }

    this.logger.error(`Portal configuration ${configuration.id}:`);

    for (const problem of problems) {
      this.logger.error(`  ${problem}`);
    }

    this.exitCode = 1;
  }
}
