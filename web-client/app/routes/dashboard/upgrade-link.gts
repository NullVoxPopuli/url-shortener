import type { TOC } from '@ember/component/template-only';
import type { BillingStatus } from '#app/data/types';

export function ownerName(billing: BillingStatus) {
  return billing.owner.name ?? 'the account owner';
}

interface Signature {
  Element: HTMLAnchorElement;
  Args: {
    billing: BillingStatus;
  };
  Blocks: {
    default: [];
  };
}

/**
 * Only the account owner can change the plan, so a teammate is told who
 * to ask instead of being sent to pricing.
 */
export const UpgradeLink: TOC<Signature> = <template>
  {{#if @billing.canManageBilling}}
    <a href="/pricing" ...attributes>{{yield}}</a>
  {{else}}
    <span data-test-ask-owner>Ask {{ownerName @billing}} about upgrading.</span>
  {{/if}}
</template>;
