import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { service } from '@ember/service';

import { Request } from '@warp-drive/ember';
import { dataFromEvent } from 'ember-primitives/components/form';
import { Badge, Button, InlineConfirmButton } from 'nvp.ui';

import { messageFrom } from '#app/data/errors';
import { text } from '#app/data/form';
import { invalidateLinks } from '#app/data/link-import';
import { createDomain, deleteDomain, updateDomainApps, verifyDomain } from '#app/data/requests';

import { formatDate } from '../format';
import { AppLinksForm } from './app-links-form.gts';
import { DomainSetup } from './domain-setup.gts';

import type { Store } from '@warp-drive/core';
import type { ReactiveDataDocument } from '@warp-drive/core/reactive';
import type { Future } from '@warp-drive/core/request';
import type { BillingStatus, CustomDomain, DomainApps } from '#app/data/types';

function hasInactive(domains: CustomDomain[]) {
  return domains.some((domain) => !domain.isActive);
}

function unverified(domains: CustomDomain[]) {
  return domains.filter((domain) => !domain.isVerified);
}

/**
 * This app deploys apart from the api. An api from before app links leaves
 * the lists out, and cannot save them.
 */
function supportsApps(domain: CustomDomain) {
  return Boolean(domain.iosAppIds && domain.androidApps);
}

function withAppLinks(domains: CustomDomain[]) {
  return domains.filter((domain) => domain.isVerified && supportsApps(domain));
}

const AUTO_CHECK_EVERY = 30_000;

interface Signature {
  Args: {
    accountId: string;
    isAdmin: boolean;
    billing: Future<ReactiveDataDocument<BillingStatus>>;
    domains: Future<ReactiveDataDocument<CustomDomain[]>>;
  };
}

export default class DomainManager extends Component<Signature> {
  @service declare store: Store;

  @tracked isWorking = false;
  @tracked error: string | null = null;
  @tracked checkedIds = new Set<string>();

  wasChecked = (domain: CustomDomain) => this.checkedIds.has(domain.id);

  add = async (event: SubmitEvent) => {
    event.preventDefault();

    const form = event.currentTarget as HTMLFormElement;
    const hostname = text(dataFromEvent(event).hostname);

    if (!hostname) return;

    this.isWorking = true;
    this.error = null;

    try {
      await this.store.request(createDomain(this.store, hostname, this.args.accountId));
      form.reset();
    } catch (error) {
      this.error = messageFrom(error);
    } finally {
      this.isWorking = false;
    }
  };

  check = async (domain: CustomDomain) => {
    const wasVerified = domain.isVerified;

    await this.store.request(verifyDomain(domain, this.args.accountId));

    // The links say whether their domain is ready.
    if (domain.isVerified !== wasVerified) invalidateLinks(this.store);

    this.checkedIds = new Set([...this.checkedIds, domain.id]);
  };

  /**
   * Leaves the buttons and messages alone, because the user did not ask
   * for this check. The next one retries a failure.
   */
  autoCheck = async (domain: CustomDomain) => {
    if (this.isWorking) return;

    try {
      await this.check(domain);
    } catch (error) {
      console.warn(error);
    }
  };

  verify = async (domain: CustomDomain) => {
    this.isWorking = true;
    this.error = null;

    try {
      await this.check(domain);
    } catch (error) {
      this.error = messageFrom(error);
    } finally {
      this.isWorking = false;
    }
  };

  saveApps = (domain: CustomDomain, apps: DomainApps) =>
    this.store.request(updateDomainApps(domain, apps, this.args.accountId));

  remove = async (domain: CustomDomain) => {
    this.isWorking = true;
    this.error = null;

    try {
      await this.store.request(deleteDomain(domain, this.args.accountId));
      invalidateLinks(this.store);
    } catch (error) {
      this.error = messageFrom(error);

      throw error;
    } finally {
      this.isWorking = false;
    }
  };

  <template>
    <div class="page-shell">
      <h1>Domains</h1>

      <section class="page-card surface">
        <h2>Custom domains</h2>

        <Request @request={{@domains}} @autorefresh="invalid">
          <:loading>
            <p class="muted">Loading domains…</p>
          </:loading>

          <:error>
            <p class="warning">Could not load domains. Refresh to try again.</p>
          </:error>

          <:content as |doc|>
            {{#if doc.data.length}}
              <div class="table-scroll">
                <table class="domain-table">
                  <thead>
                    <tr>
                      <th scope="col">Hostname</th>
                      <th scope="col">Added</th>
                      <th scope="col">Status</th>
                      {{#if @isAdmin}}
                        <th scope="col">Actions</th>
                      {{/if}}
                    </tr>
                  </thead>
                  <tbody>
                    {{#each doc.data as |domain|}}
                      <tr>
                        <td><code>{{domain.hostname}}</code></td>
                        <td>{{formatDate domain.createdAt}}</td>
                        <td>
                          {{#if (not domain.isActive)}}
                            <Badge @variant="danger">Inactive</Badge>
                          {{else if domain.isVerified}}
                            Active
                          {{else}}
                            Setup needed
                          {{/if}}
                        </td>
                        {{#if @isAdmin}}
                          <td>
                            <InlineConfirmButton
                              @variant="danger"
                              @tooltip="Links on this domain stop resolving"
                              @disabled={{if this.isWorking "Working..."}}
                              @onConfirm={{fn this.remove domain}}
                            >
                              Remove
                            </InlineConfirmButton>
                          </td>
                        {{/if}}
                      </tr>
                    {{/each}}
                  </tbody>
                </table>
              </div>

              {{#if (hasInactive doc.data)}}
                <p class="warning" data-test-inactive-domains>
                  Inactive domains are over your plan's limit, and their links do not redirect.
                  Upgrade, or remove a domain to turn the next one back on.
                </p>
              {{/if}}

              {{#if @isAdmin}}
                {{#each (unverified doc.data) as |domain|}}
                  <DomainSetup
                    @domain={{domain}}
                    @isWorking={{this.isWorking}}
                    @wasChecked={{this.wasChecked domain}}
                    @onCheck={{this.verify}}
                    @autoCheckEvery={{AUTO_CHECK_EVERY}}
                    @onAutoCheck={{this.autoCheck}}
                  />
                {{/each}}

                <Request @request={{@billing}} @autorefresh="invalid">
                  <:content as |billingDoc|>
                    {{#each (withAppLinks doc.data) as |domain|}}
                      <AppLinksForm
                        @domain={{domain}}
                        @billing={{billingDoc.data}}
                        @onSave={{this.saveApps}}
                      />
                    {{/each}}
                  </:content>
                </Request>
              {{/if}}
            {{else}}
              <p class="muted">No custom domains yet. Add a hostname to shorten links on your own
                domain. The DNS instructions appear after you add it.</p>
            {{/if}}

            {{#if @isAdmin}}
              <form class="add-form" {{on "submit" this.add}}>
                <label>
                  <span class="visually-hidden">Hostname</span>
                  <input name="hostname" placeholder="links.example.com" required>
                </label>
                <Button
                  type="submit"
                  @variant="primary"
                  @disabled={{if this.isWorking "Working..."}}
                >
                  Add domain
                </Button>
              </form>
            {{/if}}

            {{#if this.error}}
              <p class="warning">{{this.error}}</p>
            {{/if}}
          </:content>
        </Request>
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

      .page-card h2 {
        margin: 0 0 var(--gap-3);
        font-size: 1rem;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        opacity: 0.7;
      }

      .domain-table {
        width: 100%;
        border-collapse: collapse;
        margin-bottom: var(--gap-3);
      }

      .domain-table th,
      .domain-table td {
        padding: var(--padding-2) var(--padding-3);
        text-align: left;
        border-bottom: var(--border-width) var(--border-style)
          var(--border-color);
      }

      .domain-table th {
        font-size: 0.8rem;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        opacity: 0.7;
      }

      .domain-table tbody tr:last-child td {
        border-bottom: none;
      }

      .add-form {
        display: flex;
        gap: var(--gap-2);
        margin-top: var(--gap-3);
      }

      .add-form label {
        flex: 1;
      }

      .add-form input {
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
