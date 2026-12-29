import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { service } from '@ember/service';

import { Request } from '@warp-drive/ember';
import { Button } from 'nvp.ui';
import { Pagination } from 'nvp.ui/pagination';
import { Table } from 'nvp.ui/table';

import { messageFrom } from '#app/data/errors';
import { pageOf } from '#app/data/pagination';
import { restoreLink } from '#app/data/requests';

import { formatDate } from '../format';

import type { TOC } from '@ember/component/template-only';
import type { Store } from '@warp-drive/core';
import type { ReactiveDataDocument } from '@warp-drive/core/reactive';
import type { Future } from '@warp-drive/core/request';
import type { Link } from '#app/data/types';
import type { CellSignature, Row, TableColumn } from 'nvp.ui';

function isPaged(totalPages: number) {
  return totalPages > 1;
}

function deletedOn({ row }: { row: Row<Link> }) {
  return formatDate(row.data.deletedAt);
}

/**
 * What the action cell needs beyond the row. It rides on the column
 * config, which a Cell reads through `@column.config`.
 */
interface ActionsConfig {
  onRestore: (link: Link) => unknown;
  isWorking: boolean;
}

function actionsOf(column: { config: object }) {
  return column.config as ActionsConfig;
}

const RestoreCell: TOC<CellSignature<Link>> = <template>
  {{#if @row.data.canChange}}
    {{#let (actionsOf @column) as |actions|}}
      <Button
        class="restore-button"
        aria-label="Restore {{@row.data.shortUrl}}"
        @disabled={{if actions.isWorking "Working..."}}
        @onClick={{fn actions.onRestore @row.data}}
      >
        Restore
      </Button>
    {{/let}}
  {{/if}}
</template>;

const OriginalCell: TOC<CellSignature<Link>> = <template>
  <span class="original">{{@row.data.original}}</span>

  <style scoped>
    .original {
      overflow-wrap: anywhere;
    }
  </style>
</template>;

interface Signature {
  Args: {
    accountId: string;
    links: Future<ReactiveDataDocument<Link[]>>;
  };
}

export class DeletedLinks extends Component<Signature> {
  @service declare store: Store;

  @tracked isWorking = false;
  @tracked error: string | null = null;

  restore = async (link: Link) => {
    this.isWorking = true;
    this.error = null;

    try {
      await this.store.request(restoreLink(link, this.args.accountId));
    } catch (error) {
      this.error = messageFrom(error);
    } finally {
      this.isWorking = false;
    }
  };

  get columns(): TableColumn<Link>[] {
    const isWorking = () => this.isWorking;

    return [
      { key: 'shortUrl', name: 'Short link' },
      { key: 'original', name: 'Original URL', Cell: OriginalCell },
      { key: 'deletedAt', name: 'Deleted', nowrap: true, value: deletedOn },
      {
        key: 'actions',
        name: 'Actions',
        align: 'end',
        Cell: RestoreCell,
        onRestore: this.restore,
        // Lazy, because new columns re-create every cell, and that drops the focus.
        get isWorking() {
          return isWorking();
        },
      },
    ];
  }

  <template>
    <div class="page-shell">
      <h1>Deleted links</h1>

      <section class="page-card surface">
        <p>Deleted links do not redirect. You can restore a link for 31 days after you delete it.
          After that, we erase the link and its visits.</p>

        {{#if this.error}}
          <p class="warning" role="alert">{{this.error}}</p>
        {{/if}}

        <Request @request={{@links}} @autorefresh="invalid">
          <:loading>
            <p class="muted">Loading your deleted links…</p>
          </:loading>

          <:error>
            <p class="warning">Could not load your deleted links. Refresh to try again.</p>
          </:error>

          <:content as |linksDoc|>
            {{#let (pageOf linksDoc) as |page|}}
              <Table @caption="Deleted links" @columns={{this.columns}} @data={{linksDoc.data}}>
                <:empty>No deleted links.</:empty>

                <:footer>
                  {{#if (isPaged page.totalPages)}}
                    <span class="muted">Page {{page.currentPage}} of {{page.totalPages}}</span>
                    <Pagination @totalPages={{page.totalPages}} aria-label="Deleted link pages" />
                  {{/if}}
                </:footer>
              </Table>
            {{/let}}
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

      .page-card > p {
        margin: 0 0 var(--gap-3);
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
