import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { service } from '@ember/service';

import { cacheKeyFor } from '@warp-drive/core';
import { Request } from '@warp-drive/ember';
import { dataFromEvent } from 'ember-primitives/components/form';
import { Button } from 'nvp.ui';
import { Pagination } from 'nvp.ui/pagination';

import { messageFor, messageFrom } from '#app/data/errors';
import { text } from '#app/data/form';
import { pageOf } from '#app/data/pagination';
import { createLink, deleteLink, updateLink } from '#app/data/requests';
import { shortAccountId } from '#utils/account';

import { DeviceDestinationFields } from '../device-destination-fields.gts';
import { LinksTable } from '../links-table.gts';
import { PathField } from '../path-field.gts';
import { isWatermarked } from '../qr-code.gts';
import { previewFrom, SocialPreviewFields } from '../social-preview-fields.gts';
import { UpgradeLink } from '../upgrade-link.gts';

import type { LinkEditing } from '../links-table.gts';
import type { Store } from '@warp-drive/core';
import type { ReactiveDataDocument } from '@warp-drive/core/reactive';
import type { Future } from '@warp-drive/core/request';
import type { BillingStatus, CustomDomain, Link } from '#app/data/types';

function isExhausted(billing: BillingStatus) {
  return billing.usage.remaining === 0;
}

function hasNoEdits(billing: BillingStatus) {
  return billing.plan.linkEditsPerMonth === 0;
}

function needsSetup(domains: CustomDomain[], hostname: string) {
  return domains.some((domain) => domain.hostname === hostname && !domain.isVerified);
}

function errorMessage(error: unknown) {
  return messageFrom(error);
}

function isPaged(totalPages: number) {
  return totalPages > 1;
}

interface Signature {
  Args: {
    accountId: string;
    billing: Future<ReactiveDataDocument<BillingStatus>>;
    links: Future<ReactiveDataDocument<Link[]>>;
    domains: Future<ReactiveDataDocument<CustomDomain[]>>;
  };
}

export default class LinkManager extends Component<Signature> {
  @service declare store: Store;

  @tracked isWorking = false;
  @tracked error: string | null = null;
  @tracked editingId: string | null = null;
  /** The custom domain chosen for the new link. Paths need one. */
  @tracked domain = '';
  @tracked createPathError: string | null = null;
  @tracked editPathError: string | null = null;

  chooseDomain = (event: Event) => {
    this.domain = (event.currentTarget as HTMLSelectElement).value;
    this.createPathError = null;
  };

  /** Replaced after each create, so the preview fields start over. */
  @tracked newLinks = [{}];

  /**
   * Reading `editingId` here makes the table re-render on change.
   */
  editingFor = (billing: BillingStatus): LinkEditing => ({
    id: this.editingId,
    remaining: billing.usage.editsRemaining,
    canSetExpiration: billing.plan.linkExpiration,
    canSetDeviceDestinations: billing.plan.deviceDestinations,
    canSetPreview: billing.plan.socialPreviews,
    pathError: this.editPathError,
    start: (link: Link) => {
      this.error = null;
      this.editPathError = null;
      this.editingId = link.id;
    },
    cancel: () => {
      this.editingId = null;
    },
    save: (link: Link, editable: Link) => this.edit(link, editable),
  });

  edit = async (link: Link, editable: Link) => {
    const changed = this.store.cache.changedAttrs(cacheKeyFor(editable));

    if (Object.keys(changed).length === 0) {
      this.editingId = null;

      return;
    }

    this.isWorking = true;
    this.error = null;
    this.editPathError = null;

    try {
      await this.store.request(updateLink(this.store, editable, this.args.accountId));
      this.editingId = null;
    } catch (error) {
      this.editPathError = messageFor(error, 'path');
      if (!this.editPathError) this.error = messageFrom(error);
    } finally {
      this.isWorking = false;
    }
  };

  /**
   * Mutations invalidate the link and billing queries, and the
   * <Request> components reload them.
   */
  create = async (event: SubmitEvent) => {
    event.preventDefault();

    const form = event.currentTarget as HTMLFormElement;
    const data = dataFromEvent(event);
    const url = text(data.url);
    const domain = text(data.domain) || null;
    const iosUrl = text(data.iosUrl) || null;
    const androidUrl = text(data.androidUrl) || null;
    const path = text(data.path) || null;

    if (!url) return;

    this.isWorking = true;
    this.error = null;
    this.createPathError = null;

    try {
      // A plan without previews has no preview fields in the form.
      const preview = 'previewTitle' in data ? previewFrom(data) : {};

      await this.store.request(
        createLink(this.store, { original: url, domain, path, iosUrl, androidUrl, ...preview }, this.args.accountId)
      );
      form.reset();
      this.newLinks = [{}];
      this.domain = '';
    } catch (error) {
      this.createPathError = messageFor(error, 'path');
      if (!this.createPathError) this.error = messageFrom(error);
    } finally {
      this.isWorking = false;
    }
  };

  delete = async (link: Link) => {
    this.isWorking = true;
    this.error = null;

    try {
      await this.store.request(deleteLink(link, this.args.accountId));
    } catch (error) {
      this.error = messageFrom(error);

      throw error;
    } finally {
      this.isWorking = false;
    }
  };

  <template>
    <div class="page-shell">
      <h1>Links</h1>

      <Request @request={{@billing}} @autorefresh="invalid">
        <:loading>
          <p class="muted">Loading…</p>
        </:loading>

        <:error>
          <p class="warning">Could not load your account. Refresh to try
            again.</p>
        </:error>

        <:content as |billingDoc|>
          <Request @request={{@links}} @autorefresh="invalid">
            <:loading>
              <p class="muted">Loading your links…</p>
            </:loading>

            <:error as |error|>
              <p class="warning">Could not load your links. Refresh to try
                again.</p>
              <p class="warning">{{errorMessage error}}</p>
            </:error>

            <:content as |linksDoc|>
                <section class="page-card surface">
                  <h2>Create a link</h2>

                  {{#if (isExhausted billingDoc.data)}}
                    <p class="warning">You've used your
                      {{billingDoc.data.plan.monthlyLinkLimit}}
                      links for this month.
                      <UpgradeLink @billing={{billingDoc.data}}>Upgrade for more.</UpgradeLink></p>
                  {{else}}
                    <form
                      class="create-form"
                      {{on "submit" this.create}}
                    >
                      <label>
                        <span class="visually-hidden">Long URL</span>
                        <input
                          name="url"
                          placeholder="https://enter.a.long/url"
                          required
                        >
                      </label>
                      <Request @request={{@domains}} @autorefresh="invalid">
                        <:content as |domainsDoc|>
                          {{#if domainsDoc.data.length}}
                            <label>
                              <span class="visually-hidden">Domain</span>
                              <select name="domain" {{on "change" this.chooseDomain}}>
                                <option value="">Default domain</option>
                                {{#each domainsDoc.data as |domain|}}
                                  {{#if (not domain.isActive)}}
                                    <option value={{domain.hostname}} disabled>
                                      {{domain.hostname}} (inactive)
                                    </option>
                                  {{else}}
                                    <option
                                      value={{domain.hostname}}
                                    >{{domain.hostname}}{{unless domain.isVerified " (not set up)"}}</option>
                                  {{/if}}
                                {{/each}}
                              </select>
                            </label>
                            {{#if (needsSetup domainsDoc.data this.domain)}}
                              <p class="domain-warning warning" data-test-domain-warning>{{this.domain}}
                                is not set up yet, so this link will not work until you finish its setup under
                                <a href="/{{shortAccountId @accountId}}/domains">Domains</a>.</p>
                            {{/if}}
                          {{/if}}
                        </:content>
                      </Request>
                      {{#if this.domain}}
                        <div class="create-path">
                          <PathField @domain={{this.domain}} @error={{this.createPathError}} />
                        </div>
                      {{/if}}
                      {{#if billingDoc.data.plan.deviceDestinations}}
                        <div class="create-form-devices">
                          <DeviceDestinationFields />
                        </div>
                      {{/if}}
                      {{#if billingDoc.data.plan.socialPreviews}}
                        {{#each this.newLinks key="@identity"}}
                          <SocialPreviewFields />
                        {{/each}}
                      {{/if}}
                      <Button
                        type="submit"
                        @variant="primary"
                        @disabled={{if this.isWorking "Working..."}}
                      >
                        Shorten
                      </Button>
                    </form>
                    {{#if billingDoc.data.usage.remaining}}
                      <p class="muted">{{billingDoc.data.usage.remaining}}
                        remaining this month</p>
                    {{/if}}
                  {{/if}}

                  <p>Do you have many links?
                    <a href="/{{shortAccountId @accountId}}/import-links">Import a CSV file</a>.</p>

                  {{#if this.error}}
                    <p class="warning">{{this.error}}</p>
                  {{/if}}
                </section>

                <section class="page-card surface">
                  <h2>Your links</h2>

                  {{#if (hasNoEdits billingDoc.data)}}
                    <p class="muted">Your plan does not include link edits.
                      <UpgradeLink @billing={{billingDoc.data}}>Upgrade to change destinations and
                        expirations.</UpgradeLink></p>
                  {{else if billingDoc.data.usage.editsRemaining}}
                    <p class="muted">{{billingDoc.data.usage.editsRemaining}}
                      link edits remaining this month</p>
                  {{else if billingDoc.data.plan.linkEditsPerMonth}}
                    <p class="warning">You've used your
                      {{billingDoc.data.plan.linkEditsPerMonth}}
                      link edits for this month.</p>
                  {{/if}}

                  {{#let (pageOf linksDoc) as |page|}}
                    <LinksTable
                      @links={{linksDoc.data}}
                      @watermark={{isWatermarked billingDoc.data}}
                      @onDelete={{this.delete}}
                      @isDeleting={{this.isWorking}}
                      @editing={{this.editingFor billingDoc.data}}
                    >
                      <:footer>
                        {{#if (isPaged page.totalPages)}}
                          <span class="muted">Page
                            {{page.currentPage}}
                            of
                            {{page.totalPages}}</span>
                          <Pagination @totalPages={{page.totalPages}} aria-label="Link pages" />
                        {{/if}}
                      </:footer>
                    </LinksTable>
                  {{/let}}
                </section>
            </:content>
          </Request>
        </:content>
      </Request>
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

      .page-card p {
        margin: var(--gap-2) 0 0;
      }

      .create-form {
        display: flex;
        flex-wrap: wrap;
        gap: var(--gap-2);
      }

      .create-form-devices {
        flex-basis: 100%;
      }

      .create-form .domain-warning {
        flex-basis: 100%;
        margin: 0;
      }

      .create-path {
        flex-basis: 100%;
      }

      .create-form label:first-child {
        flex: 1;
      }

      .create-form label {
        min-width: 0;
      }

      .create-form select {
        max-width: 100%;
        height: 100%;
        padding: 0.5rem 1rem;
        border-radius: var(--radius);
        border: var(--border-width) var(--border-style) var(--border-color);
        background: var(--color-page-background);
        color: var(--color-text);
      }

      .create-form input {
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
