import Component from '@glimmer/component';
import { service } from '@ember/service';

import { Button } from 'nvp.ui';

import config from '#config';

import { GitHubMark, GoogleMark } from '../../auth/provider-marks.gts';

import type RouterService from '@ember/routing/router-service';
import type CurrentUserService from '#services/current-user';

const providers = [
  { key: 'github', name: 'GitHub', Mark: GitHubMark },
  { key: 'google', name: 'Google', Mark: GoogleMark },
] as const;

const errors: Record<string, string> = {
  taken: 'That login already belongs to another user, so it was not connected.',
  has_another: 'You already have another login from that provider, so it was not connected.',
};

const connectUrl = (provider: string) => `${config.authOrigin}/_/auth/connect/${provider}`;

export class Logins extends Component<{ Args: { error?: string } }> {
  @service declare currentUser: CurrentUserService;
  @service declare router: RouterService;

  get error() {
    const { error } = this.args;

    return error ? (errors[error] ?? 'The login was not connected. Please try again.') : undefined;
  }

  /**
   * This page, without the error of an earlier attempt.
   */
  get returnTo() {
    return this.router.currentURL?.split('?')[0];
  }

  isConnected = (provider: 'github' | 'google') => this.currentUser.hasLogin(provider);

  <template>
    <div class="logins">
      <h1>Logins</h1>
      <p>Connect both, and either one opens this same user.</p>

      {{#if this.error}}
        <p class="warning" role="alert">{{this.error}}</p>
      {{/if}}

      <ul>
        {{#each providers as |provider|}}
          <li data-test-login={{provider.key}}>
            <span class="provider"><provider.Mark /> {{provider.name}}</span>
            {{#if (this.isConnected provider.key)}}
              <span class="connected">Connected</span>
            {{else}}
              {{! A POST, so that another site cannot start this }}
              <form method="post" action={{connectUrl provider.key}}>
                <input type="hidden" name="return_to" value={{this.returnTo}} />
                <Button type="submit" @variant="secondary">Connect {{provider.name}}</Button>
              </form>
            {{/if}}
          </li>
        {{/each}}
      </ul>
    </div>

    <style scoped>
      .logins {
        display: grid;
        gap: var(--gap-4);
        max-width: 34rem;
      }

      .logins :is(h1, p, form) {
        margin: 0;
      }

      .logins ul {
        display: grid;
        gap: var(--gap-3);
        margin: 0;
        padding: 0;
        list-style: none;
      }

      .logins li {
        display: flex;
        align-items: center;
        justify-content: space-between;
        min-height: 2.5rem;
        padding: var(--padding-3) var(--padding-4);
        border: var(--border-width) var(--border-style) var(--border-color);
        border-radius: var(--radius);
        background: var(--surface-background-color);
      }

      .provider {
        display: flex;
        align-items: center;
        gap: var(--gap-3);
      }

      .connected {
        opacity: 0.7;
      }

      .warning {
        color: var(--color-danger);
      }
    </style>
  </template>
}
