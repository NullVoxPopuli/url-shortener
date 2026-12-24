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

function eq(a: string, b: string) {
  return a === b;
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

  get hasMultiple() {
    return this.memberships.length > 1;
  }

  <template>
    <div class="account-switcher">
      {{#if this.hasMultiple}}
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
          </menu.Content>
        </Menu>
        {{/let}}
      {{else}}
        <span class="label">Account</span>
        <span class="single-account">{{this.current.accountName}}</span>
      {{/if}}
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

      .single-account {
        font-weight: 600;
      }
    </style>
  </template>
}
