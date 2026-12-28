import Component from '@glimmer/component';
import { cached, tracked } from '@glimmer/tracking';
import { service } from '@ember/service';

import { Request } from '@warp-drive/ember';
import { Button } from 'nvp.ui';
import { FileDrop } from 'nvp.ui/file-drop';

import { parseCsv } from '#app/data/csv';
import { messageFrom } from '#app/data/errors';
import {
  errorOf,
  findColumns,
  hasHeader,
  importBatch,
  invalidateLinks,
  toBatches,
  toImportRows,
  toResultCsv,
} from '#app/data/link-import';
import { shortAccountId } from '#utils/account';

import { UpgradeLink } from '../upgrade-link.gts';

import type { Store } from '@warp-drive/core';
import type { ReactiveDataDocument } from '@warp-drive/core/reactive';
import type { Future } from '@warp-drive/core/request';
import type { Columns, ImportResult, ImportRow } from '#app/data/link-import';
import type { BillingStatus, CustomDomain } from '#app/data/types';

const SHOWN = 10;

function firstOf<T>(items: T[]) {
  return items.slice(0, SHOWN);
}

function moreThanShown(items: unknown[]) {
  return Math.max(items.length - SHOWN, 0);
}

function isSame(a: unknown, b: unknown) {
  return a === b;
}

function isOverQuota(billing: BillingStatus, count: number) {
  const { remaining } = billing.usage;

  return remaining !== null && count > remaining;
}

/**
 * A domain that is not set up yet can be chosen, to check the file
 * before its DNS changes.
 */
function isReady(domains: CustomDomain[], hostname: string) {
  return (
    hostname === '' || domains.some((domain) => domain.hostname === hostname && domain.isVerified)
  );
}

function selectedOf(event: Event) {
  return (event.currentTarget as HTMLSelectElement).value;
}

function indexFrom(value: string) {
  return value === '' ? null : Number(value);
}

function download(name: string, text: string) {
  const link = document.createElement('a');

  link.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

interface CsvFile {
  name: string;
  records: string[][];
}

interface Signature {
  Args: {
    accountId: string;
    billing: Future<ReactiveDataDocument<BillingStatus>>;
    domains: Future<ReactiveDataDocument<CustomDomain[]>>;
  };
}

export class LinkImport extends Component<Signature> {
  @service declare store: Store;

  @tracked file: CsvFile | null = null;
  @tracked hasHeader = true;
  @tracked columns: Columns = { original: null, path: null, utm: [] };
  @tracked addsUtm = true;
  /** Empty for the default domain, which has no custom paths. */
  @tracked domain = '';

  @tracked isStarted = false;
  @tracked isWorking = false;
  @tracked error: string | null = null;
  @tracked results = new Map<ImportRow, ImportResult>();

  open = async ([file]: File[]) => {
    if (!file) return;

    this.error = null;
    this.file = null;

    try {
      const records = parseCsv(await file.text());

      this.hasHeader = hasHeader(records[0] ?? []);
      this.columns = findColumns(this.hasHeader ? (records[0] ?? []) : []);
      this.file = { name: file.name, records };
    } catch (error) {
      this.error = `Could not read ${file.name}. ${error instanceof Error ? error.message : ''}`;
    }
  };

  reset = () => {
    this.file = null;
    this.isStarted = false;
    this.error = null;
    this.results = new Map();
  };

  toggleHeader = () => {
    this.hasHeader = !this.hasHeader;
  };

  toggleUtm = () => {
    this.addsUtm = !this.addsUtm;
  };

  chooseDomain = (event: Event) => {
    this.domain = selectedOf(event);
  };

  chooseOriginal = (event: Event) => {
    this.columns = { ...this.columns, original: indexFrom(selectedOf(event)) };
  };

  choosePath = (event: Event) => {
    this.columns = { ...this.columns, path: indexFrom(selectedOf(event)) };
  };

  get columnNames() {
    const records = this.file?.records ?? [];
    const count = records.reduce((most, record) => Math.max(most, record.length), 0);

    return Array.from({ length: count }, (_, index) => {
      const name = this.hasHeader ? records[0]?.[index]?.trim() : '';

      return name || `Column ${index + 1}`;
    });
  }

  @cached
  get rows() {
    if (!this.file) return [];

    return toImportRows(this.file.records, {
      hasHeader: this.hasHeader,
      columns: this.columns,
      keepsPaths: this.domain !== '',
      addsUtm: this.addsUtm,
    });
  }

  @cached
  get problems() {
    return this.rows.filter((row) => row.problem);
  }

  @cached
  get importable() {
    return this.rows.filter((row) => !row.problem);
  }

  get shortened() {
    return this.importable.filter((row) => row.isShortened).length;
  }

  get onOtherHosts() {
    if (!this.domain) return 0;

    return this.importable.filter((row) => row.oldHost && row.oldHost !== this.domain).length;
  }

  get withoutPath() {
    return this.importable.filter((row) => !row.path).length;
  }

  get done() {
    return this.importable.filter((row) => this.results.has(row)).length;
  }

  get isFinished() {
    return this.done === this.importable.length;
  }

  countOf = (status: ImportResult['status']) =>
    this.importable.filter((row) => this.results.get(row)?.status === status).length;

  get failed() {
    return this.importable
      .filter((row) => this.results.get(row)?.status === 'error')
      .map((row) => ({ row, message: errorOf(this.results.get(row)) }));
  }

  /**
   * Sends the rows that have no result yet, so that it can continue
   * after a failed request.
   */
  start = async () => {
    if (this.isWorking) return;

    this.isStarted = true;
    this.isWorking = true;
    this.error = null;

    try {
      for (const batch of toBatches(this.importable.filter((row) => !this.results.has(row)))) {
        const results = await importBatch(batch, this.domain || null, this.args.accountId);

        if (this.isDestroying) break;

        const next = new Map(this.results);

        results.forEach((result, index) => {
          const row = batch[index];

          if (row) next.set(row, result);
        });
        this.results = next;
      }
    } catch (error) {
      this.error = messageFrom(error);
    } finally {
      this.isWorking = false;
      invalidateLinks(this.store);
    }
  };

  downloadResults = () => {
    const results = new Map(this.results);

    for (const row of this.problems) {
      results.set(row, { status: 'error', error: { detail: row.problem ?? undefined } });
    }

    download('nvp-import-results.csv', toResultCsv(this.rows, results));
  };

  <template>
    <div class="page-shell">
      <h1>Import links</h1>

      {{#if this.isStarted}}
        <section class="page-card surface">
          <h2>{{if this.isWorking "Importing" "Results"}}</h2>

          <progress
            aria-label="Imported rows"
            value={{this.done}}
            max={{this.importable.length}}
          ></progress>
          <p role="status">{{this.done}} of {{this.importable.length}} rows done</p>

          {{#if this.isWorking}}
            <p class="muted">Keep this page open until the import is done.</p>
          {{else}}
            {{#if this.error}}
              <p class="warning" role="alert">The import stopped. {{this.error}}</p>
            {{/if}}

            <ul class="counts">
              <li>{{this.countOf "created"}} created</li>
              <li>{{this.countOf "exists"}} already existed</li>
              <li>{{this.countOf "error"}} failed</li>
              {{#if this.problems.length}}
                <li>{{this.problems.length}} skipped, because of a problem in the file</li>
              {{/if}}
            </ul>

            {{#if this.failed.length}}
              <ul class="problems">
                {{#each (firstOf this.failed) as |failure|}}
                  <li>Row {{failure.row.number}}: {{failure.message}}</li>
                {{/each}}
              </ul>
              {{#if (moreThanShown this.failed)}}
                <p>And {{moreThanShown this.failed}} more. The downloaded file lists them all.</p>
              {{/if}}
            {{/if}}

            <div class="actions">
              {{#unless this.isFinished}}
                <Button @variant="primary" @onClick={{this.start}}>Continue</Button>
              {{/unless}}
              <Button @onClick={{this.downloadResults}}>Download results</Button>
              <Button @onClick={{this.reset}}>Import another file</Button>
              <a href="/{{shortAccountId @accountId}}/links">Go to your links</a>
            </div>

            {{#unless this.isFinished}}
              {{#if this.withoutPath}}
                <p class="muted">The rows of the request that failed can be saved already. Look at
                  your links before you continue, because rows without a path can be created twice.</p>
              {{/if}}
            {{/unless}}
          {{/if}}
        </section>
      {{else}}
        <section class="page-card surface">
          <h2>File</h2>

          <p>Choose a CSV file with one link in each row. It needs a column for the destination, and it
            can have a column for the old path or short link. The export from Firebase Dynamic Links
            works: import one file for each domain.</p>

          <FileDrop @accept=".csv,text/csv" @onFiles={{this.open}}>
            {{#if this.file}}
              {{this.file.name}}
            {{else}}
              Drop a CSV file here, or click to choose one
            {{/if}}
          </FileDrop>

          {{#if this.error}}
            <p class="warning" role="alert">{{this.error}}</p>
          {{/if}}
        </section>

        {{#if this.file}}
          <section class="page-card surface">
            <h2>Options</h2>

            <div class="options">
              <Request @request={{@domains}}>
                <:loading>
                  <p class="muted">Loading domains…</p>
                </:loading>
                <:error>
                  <p class="warning">Could not load your domains. Refresh to try again.</p>
                </:error>
                <:content as |domainsDoc|>
                  <label>
                    <span>Domain</span>
                    <select name="domain" {{on "change" this.chooseDomain}}>
                      <option value="" selected={{isSame this.domain ""}}>Default domain</option>
                      {{#each domainsDoc.data as |domain|}}
                        {{#if (not domain.isActive)}}
                          <option value={{domain.hostname}} disabled>
                            {{domain.hostname}} (inactive)
                          </option>
                        {{else}}
                          <option
                            value={{domain.hostname}}
                            selected={{isSame this.domain domain.hostname}}
                          >{{domain.hostname}}{{unless domain.isVerified " (preview only)"}}</option>
                        {{/if}}
                      {{/each}}
                    </select>
                  </label>
                </:content>
              </Request>

              <label>
                <span>Destination column</span>
                <select name="original" {{on "change" this.chooseOriginal}}>
                  <option value="" selected={{isSame this.columns.original null}}>Choose a column</option>
                  {{#each this.columnNames as |name index|}}
                    <option
                      value={{index}}
                      selected={{isSame this.columns.original index}}
                    >{{name}}</option>
                  {{/each}}
                </select>
              </label>

              <label>
                <span>Old path or short link column</span>
                <select name="path" {{on "change" this.choosePath}}>
                  <option value="" selected={{isSame this.columns.path null}}>None</option>
                  {{#each this.columnNames as |name index|}}
                    <option
                      value={{index}}
                      selected={{isSame this.columns.path index}}
                    >{{name}}</option>
                  {{/each}}
                </select>
              </label>
            </div>

            <label class="check">
              <input
                type="checkbox"
                name="hasHeader"
                checked={{this.hasHeader}}
                {{on "change" this.toggleHeader}}
              >
              The first row has column names
            </label>

            {{#if this.columns.utm.length}}
              <label class="check">
                <input
                  type="checkbox"
                  name="addsUtm"
                  checked={{this.addsUtm}}
                  {{on "change" this.toggleUtm}}
                >
                Add the values of the UTM columns to the destinations
              </label>
            {{/if}}

            {{#unless this.domain}}
              <p data-test-no-paths><strong>Old paths are not kept on the default domain.</strong>
                Each link gets a new generated code. To keep the paths, choose a custom domain. You can
                add one under <a href="/{{shortAccountId @accountId}}/domains">Domains</a>.</p>
            {{/unless}}
          </section>

          <section class="page-card surface">
            <h2>Preview</h2>

            {{#if (isSame this.columns.original null)}}
              <p class="warning">Choose the column that has the destinations.</p>
            {{else}}
              <p data-test-counts>{{this.rows.length}} rows, {{this.problems.length}} with problems</p>

              {{#if this.problems.length}}
                <p>Rows with problems are skipped:</p>
                <ul class="problems">
                  {{#each (firstOf this.problems) as |row|}}
                    <li>Row {{row.number}}: {{row.problem}}</li>
                  {{/each}}
                </ul>
                {{#if (moreThanShown this.problems)}}
                  <p>And {{moreThanShown this.problems}} more.</p>
                {{/if}}
              {{/if}}

              {{#if this.shortened}}
                <p class="warning" data-test-shortened>Old links with more than one part in
                  the path: {{this.shortened}}. Only the last part is kept, so these old URLs will not
                  work.</p>
              {{/if}}

              {{#if this.onOtherHosts}}
                <p class="warning" data-test-other-hosts>Old links that are not on
                  {{this.domain}}: {{this.onOtherHosts}}. The new links get the same paths, but these old
                  URLs will not go to them.</p>
              {{/if}}

              {{#if this.importable.length}}
                <div class="table">
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">Row</th>
                        <th scope="col">New link</th>
                        <th scope="col">Destination</th>
                      </tr>
                    </thead>
                    <tbody>
                      {{#each (firstOf this.importable) as |row|}}
                        <tr>
                          <td>{{row.number}}</td>
                          <td>
                            {{#if row.path}}
                              https://{{this.domain}}/{{row.path}}
                            {{else}}
                              Generated code
                            {{/if}}
                          </td>
                          <td>{{row.original}}</td>
                        </tr>
                      {{/each}}
                    </tbody>
                  </table>
                </div>

                {{#if (moreThanShown this.importable)}}
                  <p class="muted">And {{moreThanShown this.importable}} more rows.</p>
                {{/if}}

                {{#if this.withoutPath}}
                  <p data-test-duplicates>Rows without a path:
                    {{this.withoutPath}}. If you import them again, they are created again, because nvp.gg
                    cannot tell that they are the same links.</p>
                {{/if}}

                <Request @request={{@billing}} @autorefresh="invalid">
                  <:content as |billingDoc|>
                    {{#if (isOverQuota billingDoc.data this.importable.length)}}
                      <p class="warning" data-test-quota>This file has
                        {{this.importable.length}}
                        links, and you can create
                        {{billingDoc.data.usage.remaining}}
                        more this month. The rows over the limit will fail. Links that already exist do
                        not count.
                        <UpgradeLink @billing={{billingDoc.data}}>Upgrade for more.</UpgradeLink></p>
                    {{/if}}
                  </:content>
                  <:error>
                    <p class="warning">Could not load your monthly limit. Rows over the limit will
                      fail.</p>
                  </:error>
                </Request>

                <Request @request={{@domains}} @autorefresh="invalid">
                  <:content as |domainsDoc|>
                    {{#if (isReady domainsDoc.data this.domain)}}
                      <div class="actions">
                        <Button class="start-import" @variant="primary" @onClick={{this.start}}>
                          Import links
                        </Button>
                      </div>
                    {{else}}
                      <p class="warning" data-test-not-ready>{{this.domain}}
                        is not set up yet, so you can only check the file now. Finish the setup under
                        <a href="/{{shortAccountId @accountId}}/domains">Domains</a>, and then
                        import it.</p>
                    {{/if}}
                  </:content>
                  {{! The options section shows the message. }}
                  <:error></:error>
                </Request>
              {{else}}
                <p class="warning">There is nothing to import.</p>
              {{/if}}
            {{/if}}
          </section>
        {{/if}}
      {{/if}}
    </div>

    <style scoped>
      .page-shell {
        display: grid;
        gap: var(--gap-4);
      }

      .page-shell h1 {
        margin: 0;
      }

      .page-card {
        min-width: 0;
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
        margin: var(--gap-2) 0;
      }

      .options {
        display: flex;
        flex-wrap: wrap;
        gap: var(--gap-3);
        margin-bottom: var(--gap-3);
      }

      .options label {
        display: grid;
        gap: var(--gap-1);
      }

      .options span {
        font-size: 0.75rem;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        opacity: 0.7;
      }

      .options select {
        max-width: 100%;
        padding: 0.5rem 1rem;
        border-radius: var(--radius);
        border: var(--border-width) var(--border-style) var(--border-color);
        background: var(--color-page-background);
        color: var(--color-text);
      }

      .check {
        display: block;
        margin-top: var(--gap-1);
      }

      .table {
        overflow-x: auto;
      }

      .table table {
        width: 100%;
        border-collapse: collapse;
      }

      .table th,
      .table td {
        padding: 0.375rem 0.75rem 0.375rem 0;
        text-align: left;
        vertical-align: top;
        overflow-wrap: anywhere;
      }

      .problems {
        overflow-wrap: anywhere;
      }

      progress {
        width: 100%;
      }

      .actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--gap-3);
        margin-top: var(--gap-3);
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
