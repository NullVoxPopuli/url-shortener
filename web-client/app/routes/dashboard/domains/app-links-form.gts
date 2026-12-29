import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';

import { dataFromEvent } from 'ember-primitives/components/form';
import { Button } from 'nvp.ui';

import { messageFrom } from '#app/data/errors';
import { text } from '#app/data/form';
import config from '#config';

import { UpgradeLink } from '../upgrade-link.gts';

import type { AndroidApp, BillingStatus, CustomDomain, DomainApps } from '#app/data/types';

const guideUrl = config.docsOrigin + '/app-links';

/** One set of Android inputs. The id keeps typed text in place when a row is removed. */
interface Row {
  id: number;
  app: AndroidApp;
}

function toText(values: string[]) {
  return values.join('\n');
}

function toLines(value: unknown) {
  return text(value)
    .split(/[\s,]+/)
    .filter(Boolean);
}

function hasApps(domain: CustomDomain) {
  return domain.iosAppIds.length > 0 || domain.androidApps.length > 0;
}

function statusOf(domain: CustomDomain, billing: BillingStatus) {
  if (!hasApps(domain)) return 'off';

  return billing.plan.appLinks ? 'on' : 'paused';
}

interface Signature {
  Args: {
    domain: CustomDomain;
    billing: BillingStatus;
    /** Rejects with the api's error when the apps cannot be saved. */
    onSave: (domain: CustomDomain, apps: DomainApps) => Promise<unknown>;
  };
}

export class AppLinksForm extends Component<Signature> {
  nextId = 0;

  @tracked rows = this.savedRows();
  @tracked isSaving = false;
  @tracked isSaved = false;
  @tracked error: string | null = null;

  toRow(app: AndroidApp): Row {
    return { id: this.nextId++, app };
  }

  emptyRow() {
    return this.toRow({ packageName: '', fingerprints: [] });
  }

  savedRows() {
    const { androidApps } = this.args.domain;

    return androidApps.length ? androidApps.map((app) => this.toRow(app)) : [this.emptyRow()];
  }

  addRow = () => {
    this.rows = [...this.rows, this.emptyRow()];
  };

  removeRow = (row: Row) => {
    this.rows = this.rows.filter((existing) => existing !== row);
  };

  submit = (event: SubmitEvent) => {
    event.preventDefault();

    const data = dataFromEvent(event);
    const androidApps = this.rows
      .map(({ id }) => ({
        packageName: text(data[`packageName-${id}`]),
        fingerprints: toLines(data[`fingerprints-${id}`]),
      }))
      .filter((app) => app.packageName || app.fingerprints.length);

    return this.save({ iosAppIds: toLines(data.iosAppIds), androidApps });
  };

  clear = () => this.save({ iosAppIds: [], androidApps: [] });

  save = async (apps: DomainApps) => {
    this.isSaving = true;
    this.isSaved = false;
    this.error = null;

    try {
      await this.args.onSave(this.args.domain, apps);
      // The api normalizes what was typed
      this.rows = this.savedRows();
      this.isSaved = true;
    } catch (error) {
      this.error = messageFrom(error);
    } finally {
      this.isSaving = false;
    }
  };

  <template>
    <details class="app-links" data-test-app-links={{@domain.hostname}}>
      <summary>
        Open in your app:
        {{@domain.hostname}}
        <span class="muted">({{statusOf @domain @billing}})</span>
      </summary>

      <p class="muted">
        Links on this domain can open your app on phones that have it.
        <a href={{guideUrl}}>Read the setup guide</a>
      </p>

      {{#if @billing.plan.appLinks}}
        <form {{on "submit" this.submit}}>
          <label>
            <span>iOS app IDs, one per line</span>
            <textarea
              name="iosAppIds"
              rows="2"
              placeholder="ABCDE12345.com.example.app"
              spellcheck="false"
              value={{toText @domain.iosAppIds}}
            ></textarea>
          </label>

          {{#each this.rows key="id" as |row|}}
            <fieldset>
              <legend>Android app</legend>
              <label>
                <span>Package name</span>
                <input
                  name="packageName-{{row.id}}"
                  placeholder="com.example.app"
                  spellcheck="false"
                  value={{row.app.packageName}}
                >
              </label>
              <label>
                <span>SHA-256 certificate fingerprints, one per line</span>
                <textarea
                  name="fingerprints-{{row.id}}"
                  rows="2"
                  placeholder="14:6D:E9:83:C5:73:…"
                  spellcheck="false"
                  value={{toText row.app.fingerprints}}
                ></textarea>
              </label>
              <Button type="button" @variant="bare" @onClick={{fn this.removeRow row}}>
                Remove app
              </Button>
            </fieldset>
          {{/each}}

          <div class="actions">
            <Button type="submit" @variant="primary" @disabled={{if this.isSaving "Saving..."}}>
              Save apps
            </Button>
            <Button type="button" @variant="secondary" @onClick={{this.addRow}}>
              Add Android app
            </Button>
          </div>
        </form>
      {{else}}
        <p class="muted">
          {{#if (hasApps @domain)}}
            Paused, because your plan does not include this. Links open in the browser.
          {{else}}
            Your plan does not include this.
          {{/if}}
          <UpgradeLink @billing={{@billing}}>
            {{if (hasApps @domain) "Upgrade to turn your apps back on." "Upgrade to set up your apps."}}
          </UpgradeLink>
        </p>

        {{#if (hasApps @domain)}}
          <Button @variant="danger" @disabled={{if this.isSaving "Working..."}} @onClick={{this.clear}}>
            Remove apps
          </Button>
        {{/if}}
      {{/if}}

      {{#if this.isSaved}}
        <p role="status">Saved. Phones can take a few days to notice.</p>
      {{/if}}

      {{#if this.error}}
        <p class="warning" role="alert">{{this.error}}</p>
      {{/if}}
    </details>

    <style scoped>
      .app-links {
        margin-top: var(--gap-3);
      }

      .app-links summary {
        cursor: pointer;
      }

      .app-links form,
      .app-links fieldset,
      .app-links label {
        display: grid;
        gap: var(--gap-2);
      }

      .app-links fieldset {
        justify-items: start;
        margin: 0;
        border: var(--border-width) var(--border-style) var(--border-color);
        border-radius: var(--radius);
      }

      .app-links label {
        width: 100%;
      }

      .app-links input,
      .app-links textarea {
        width: 100%;
        padding: 0.5rem 1rem;
        border-radius: var(--radius);
        border: var(--border-width) var(--border-style) var(--border-color);
        background: var(--color-page-background);
        color: var(--color-text);
      }

      .actions {
        display: flex;
        gap: var(--gap-2);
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
