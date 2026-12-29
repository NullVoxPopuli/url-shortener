import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';

import { Badge, Button, InlineConfirmButton } from 'nvp.ui';
import { Table } from 'nvp.ui/table';

import { EditLinkForm } from './edit-link-form.gts';
import { formatDate } from './format';
import { QrCode } from './qr-code.gts';

import type { TOC } from '@ember/component/template-only';
import type { Link } from '#app/data/types';
import type { CellSignature, Row, TableColumn } from 'nvp.ui';

/**
 * Everything the table needs to offer editing. The owner holds the
 * editing state, so a save can close the editor.
 */
export interface LinkEditing {
  /** the link whose editor is open */
  id: string | null;
  /** null = unlimited. 0 disables the Edit button. */
  remaining: number | null;
  canSetExpiration: boolean;
  canSetDeviceDestinations: boolean;
  canSetPreview: boolean;
  /** Why the last save refused the custom path. */
  pathError?: string | null;
  start: (link: Link) => unknown;
  cancel: () => unknown;
  save: (link: Link, editable: Link) => unknown;
}

/**
 * What the action cells need beyond the row. It rides on the column
 * config, which a Cell reads through `@column.config`.
 */
interface ActionsConfig {
  onDelete?: (link: Link) => unknown;
  editing?: LinkEditing;
  isDeleting?: boolean;
}

function actionsOf(column: { config: object }) {
  return column.config as ActionsConfig;
}

/**
 * Why Edit is disabled, which the button shows as its tooltip.
 */
function editDisabledReason(editing: LinkEditing, isDeleting: boolean | undefined) {
  if (editing.remaining === 0) return 'No link edits left on your plan this month';
  if (isDeleting) return 'Working...';

  return undefined;
}

interface QrDisclosureSignature {
  Args: {
    data: string;
    watermark: boolean;
  };
}

/**
 * The QR svg is only rendered (and thus only generated) once the
 * disclosure is first opened.
 */
class QrDisclosure extends Component<QrDisclosureSignature> {
  @tracked isOpen = false;

  onToggle = (event: Event) => {
    this.isOpen = (event.currentTarget as HTMLDetailsElement).open;
  };

  <template>
    <details class="qr-details" {{on "toggle" this.onToggle}}>
      <summary>View</summary>
      {{#if this.isOpen}}
        <QrCode @data={{@data}} @watermark={{@watermark}} />
      {{/if}}
    </details>

    <style scoped>
      .qr-details summary {
        cursor: pointer;
      }

      .qr-details[open] {
        padding-bottom: var(--padding-2);
      }
    </style>
  </template>
}

const ShortLinkCell: TOC<CellSignature<Link>> = <template>
  <a href={{@row.data.shortUrl}} target="_blank" rel="noopener noreferrer">{{@row.data.shortUrl}}</a>
  {{#if @row.data.iosUrl}}
    <Badge data-test-ios title="iOS visitors have their own destination">iOS</Badge>
  {{/if}}
  {{#if @row.data.androidUrl}}
    <Badge data-test-android title="Android visitors have their own destination">Android</Badge>
  {{/if}}
  {{#if (not @row.data.isActive)}}
    <p class="notice" data-test-inactive>
      <Badge @variant="danger">Inactive</Badge>
      Its domain is over your plan's limit or no longer in this account, so it does not redirect.
    </p>
  {{else if (not @row.data.isDomainReady)}}
    <p class="notice" data-test-not-ready>
      <Badge>Not live yet</Badge>
      {{@row.data.domain}} is not set up. Finish its setup under Domains.
    </p>
  {{/if}}
  <details class="link-details">
    <summary>Details</summary>
    <dl>
      <div class="link-details-row">
        <dt>Original URL</dt>
        <dd>
          <a
            href={{@row.data.original}}
            target="_blank"
            rel="noopener noreferrer"
          >{{@row.data.original}}</a>
        </dd>
      </div>
      {{#if @row.data.iosUrl}}
        <div class="link-details-row">
          <dt>iOS URL</dt>
          <dd>
            <a
              href={{@row.data.iosUrl}}
              target="_blank"
              rel="noopener noreferrer"
            >{{@row.data.iosUrl}}</a>
          </dd>
        </div>
      {{/if}}
      {{#if @row.data.androidUrl}}
        <div class="link-details-row">
          <dt>Android URL</dt>
          <dd>
            <a
              href={{@row.data.androidUrl}}
              target="_blank"
              rel="noopener noreferrer"
            >{{@row.data.androidUrl}}</a>
          </dd>
        </div>
      {{/if}}
    </dl>
  </details>

  <style scoped>
    .notice {
      margin: var(--gap-1) 0 0;
      font-size: 0.85rem;
    }

    .link-details {
      margin-top: var(--gap-1);
      font-size: 0.85rem;
    }

    .link-details summary {
      cursor: pointer;
      opacity: 0.7;
    }

    .link-details dl {
      margin: var(--gap-2) 0 0;
      display: grid;
      gap: var(--gap-2);
    }

    .link-details-row {
      display: grid;
      gap: var(--gap-1);
    }

    .link-details dt {
      font-size: 0.75rem;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      opacity: 0.7;
    }

    .link-details dd {
      margin: 0;
      overflow-wrap: anywhere;
    }
  </style>
</template>;

const QrCell: TOC<CellSignature<Link>> = <template>
  <QrDisclosure @data={{@row.data.shortUrl}} @watermark={{watermarkOf @column}} />
</template>;

function watermarkOf(column: { config: object }) {
  return Boolean((column.config as { watermark?: boolean }).watermark);
}

const ActionsCell: TOC<CellSignature<Link>> = <template>
  {{#if @row.data.canChange}}
  {{#let (actionsOf @column) as |actions|}}
    {{#if actions.editing}}
      <Button
        class="edit-button"
        @disabled={{editDisabledReason actions.editing actions.isDeleting}}
        @onClick={{fn actions.editing.start @row.data}}
      >
        Edit
      </Button>
    {{/if}}
    {{#if actions.onDelete}}
      <InlineConfirmButton
        class="delete-button"
        @variant="danger"
        @tooltip="It stops redirecting. You can restore it for 31 days."
        @disabled={{if actions.isDeleting "Working..."}}
        @onConfirm={{fn actions.onDelete @row.data}}
      >
        Delete
      </InlineConfirmButton>
    {{/if}}
  {{/let}}
  {{/if}}
</template>;

interface Signature {
  Args: {
    links: Link[];
    watermark: boolean;
    /**
     * When provided, an Actions column with a Delete button appears
     * (the link-management page passes this; the overview does not).
     */
    onDelete?: (link: Link) => unknown;
    isDeleting?: boolean;
    /**
     * When provided, an Edit button appears (the link-management page
     * passes this; the overview does not).
     */
    editing?: LinkEditing;
  };
  Blocks: {
    /**
     * Below the table: pagination.
     */
    footer: [];
  };
}

export class LinksTable extends Component<Signature> {
  /**
   * The columns carry what their cells need: the watermark flag for
   * the QR cell, the handlers for the actions cell.
   */
  get columns(): TableColumn<Link>[] {
    const { args } = this;
    const columns: TableColumn<Link>[] = [
      { key: 'shortUrl', name: 'Short link', Cell: ShortLinkCell },
      { key: 'qr', name: 'QR code', Cell: QrCell, watermark: this.args.watermark },
      { key: 'visits', name: 'Visits', align: 'end' },
      { key: 'createdAt', name: 'Created', nowrap: true, value: createdOn },
      { key: 'expiresAt', name: 'Expires', nowrap: true, value: expiresOn },
    ];

    if (this.args.onDelete || this.args.editing) {
      columns.push({
        key: 'actions',
        name: 'Actions',
        align: 'end',
        Cell: ActionsCell,
        onDelete: this.args.onDelete,
        editing: this.args.editing,
        // Lazy, because new columns re-create every cell, and that closes an open confirm step.
        get isDeleting() {
          return args.isDeleting;
        },
      });
    }

    return columns;
  }

  /**
   * The editor sits above the table. Extra rows inside a table are
   * not accessible.
   */
  get linkBeingEdited() {
    const id = this.args.editing?.id;

    if (!id) return undefined;

    return this.args.links.find((link) => link.id === id);
  }

  <template>
    {{#if @editing}}
      {{#let this.linkBeingEdited as |link|}}
        {{#if link}}
          <section class="editor" aria-labelledby="link-editor-heading">
            <h3 id="link-editor-heading">Editing {{link.shortUrl}}</h3>
            <EditLinkForm
              @link={{link}}
              @canSetExpiration={{@editing.canSetExpiration}}
              @canSetDeviceDestinations={{@editing.canSetDeviceDestinations}}
              @canSetPreview={{@editing.canSetPreview}}
              @isSaving={{if @isDeleting true false}}
              @pathError={{@editing.pathError}}
              @onSave={{fn @editing.save link}}
              @onCancel={{@editing.cancel}}
            />
          </section>
        {{/if}}
      {{/let}}
    {{/if}}

    <Table @caption="Your links" @columns={{this.columns}} @data={{@links}} class="links-table">
      <:empty>No links yet.</:empty>

      <:footer>{{yield to="footer"}}</:footer>
    </Table>

    <style scoped>
      .editor {
        margin: 0 0 var(--gap-3);
        padding: var(--padding-3);
        border: var(--border-width) var(--border-style) var(--border-color);
        border-radius: var(--radius);
        background: var(--color-page-background);
      }

      .editor h3 {
        margin: 0 0 var(--gap-2);
        font-size: 1rem;
      }
    </style>
  </template>
}

function createdOn({ row }: { row: Row<Link> }) {
  return formatDate(row.data.createdAt);
}

function expiresOn({ row }: { row: Row<Link> }) {
  return formatDate(row.data.expiresAt);
}
