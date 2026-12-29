import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { service } from '@ember/service';

import { dataFromEvent } from 'ember-primitives/components/form';
import { Button } from 'nvp.ui';
import { getPromiseState } from 'reactiveweb/get-promise-state';

import { messageFrom } from '#app/data/errors';
import { text } from '#app/data/form';
import { createAccount } from '#app/data/requests';
import { shortAccountId } from '#utils/account';

import type RouterService from '@ember/routing/router-service';
import type { Store } from '@warp-drive/core';
import type CurrentUserService from '#services/current-user';

export class NewAccount extends Component {
  @service declare currentUser: CurrentUserService;
  @service declare router: RouterService;
  @service declare store: Store;

  @tracked request: Promise<unknown> | undefined;

  get state() {
    return this.request ? getPromiseState(this.request) : undefined;
  }

  get error() {
    return this.state?.error ? messageFrom(this.state.error.original) : null;
  }

  submit = (event: SubmitEvent) => {
    event.preventDefault();

    this.request = this.create(text(dataFromEvent(event).name));
  };

  async create(name: string) {
    const { content } = await this.store.request(createAccount(this.store, name));

    /** The account switcher and the dashboard route read the memberships. */
    await this.currentUser.refresh();

    this.router.transitionTo('dashboard', shortAccountId(content.data.id));
  }

  <template>
    <div class="page-shell">
      <h1>New account</h1>

      <section class="page-card surface">
        <p class="muted">Each account has its own links, domains, API keys, and teammates. Your plan
          covers all of them.</p>

        <form class="new-account-form" {{on "submit" this.submit}}>
          <label>
            Name
            <input name="name" required minlength="2" maxlength="64" autocomplete="off">
          </label>
          <Button
            type="submit"
            @variant="primary"
            @disabled={{if this.state.isLoading "Creating..."}}
          >
            Create account
          </Button>
        </form>

        {{#if this.error}}
          <p class="warning" role="alert">{{this.error}}</p>
        {{/if}}
      </section>
    </div>

    <style scoped>
      .page-shell {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--gap-4);
      }

      .page-shell h1 {
        margin: 0;
      }

      .page-card {
        margin: 0;
        padding: var(--padding-4) 1.5rem;
        border: var(--border-width) var(--border-style) var(--border-color);
        border-radius: var(--radius);
        background: var(--surface-background-color);
      }

      .new-account-form {
        display: flex;
        align-items: end;
        gap: var(--gap-2);
      }

      .new-account-form label {
        flex: 1;
        display: grid;
        gap: var(--gap-1);
      }

      .new-account-form input {
        width: 100%;
        padding: 0.5rem 1rem;
        border-radius: var(--radius);
        border: var(--border-width) var(--border-style) var(--border-color);
        background: var(--color-page-background);
        color: var(--color-text);
      }

      .muted {
        opacity: 0.7;
      }

      .warning {
        color: var(--color-danger);
      }
    </style>
  </template>
}
