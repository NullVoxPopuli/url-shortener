import Component from '@glimmer/component';
import { uniqueId } from '@ember/helper';
import { service } from '@ember/service';

import { Menu } from 'nvp.ui';

import { shortAccountId } from '#utils/account';

import type CurrentUserService from '#services/current-user';

interface Signature {
  Args: {
    accountId: string;
  };
}

/**
 * The active account is the URL segment — switching is navigation,
 * nothing more. Requests carry the account id, so cached data stays
 * cleanly separated per account.
 */
export class AccountSwitcher extends Component<Signature> {
  @service declare currentUser: CurrentUserService;

  get memberships() {
    return this.currentUser.memberships;
  }

  get current() {
    return this.memberships.find((membership) => membership.accountId === this.args.accountId);
  }

  get newAccountHref() {
    return `/${shortAccountId(this.args.accountId)}/new-account`;
  }

  <template>
    <div class="account-switcher">
      {{#let (uniqueId) (uniqueId) as |labelId triggerId|}}
        <span id={{labelId}} class="label">Account</span>
        <Menu @variant="default" as |menu|>
          <menu.Trigger id={{triggerId}} aria-labelledby="{{labelId}} {{triggerId}}">
            {{this.current.accountName}}
          </menu.Trigger>

          <menu.Content as |content|>
            {{#each this.memberships as |membership|}}
              <content.LinkItem
                @href="/{{shortAccountId membership.accountId}}"
                aria-current={{if (eq membership.accountId @accountId) "true"}}
              >
                {{membership.accountName}}
              </content.LinkItem>
            {{/each}}
            <content.LinkItem @href={{this.newAccountHref}}>New account</content.LinkItem>
          </menu.Content>
        </Menu>
      {{/let}}
    </div>

    <style scoped>
      .account-switcher {
        display: flex;
        align-items: center;
        gap: var(--gap-2);
      }

      .label {
        font-size: 0.85rem;
        opacity: 0.7;
      }

      /* The button names the account. The label still names the button for screen readers. */
      @media (max-width: 600px) {
        .account-switcher .label {
          display: none;
        }
      }
    </style>
  </template>
}
