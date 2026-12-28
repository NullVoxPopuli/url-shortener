import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';

import { text } from '#app/data/form';

import type { Link } from '#app/data/types';

type Preview = Pick<Link, 'previewTitle' | 'previewDescription' | 'previewImageUrl'>;

/**
 * The preview fields of a submitted form. Empty means no value.
 */
export function previewFrom(data: Record<string, unknown>): Preview {
  return {
    previewTitle: text(data.previewTitle) || null,
    previewDescription: text(data.previewDescription) || null,
    previewImageUrl: text(data.previewImageUrl) || null,
  };
}

function valueOf(event: Event) {
  return (event.target as HTMLInputElement | HTMLTextAreaElement).value.trim();
}

interface Signature {
  Args: {
    /** The link being edited. A new link has none. */
    link?: Link;
  };
}

/**
 * Inputs for the parent's form, and a card that shows roughly what
 * apps show.
 */
export class SocialPreviewFields extends Component<Signature> {
  initial = {
    title: this.args.link?.previewTitle ?? '',
    description: this.args.link?.previewDescription ?? '',
    imageUrl: this.args.link?.previewImageUrl ?? '',
  };

  @tracked title = this.initial.title;
  @tracked description = this.initial.description;
  @tracked imageUrl = this.initial.imageUrl;

  startsOpen = Object.values(this.initial).some(Boolean);

  get hasCard() {
    return Boolean(this.title || this.description || this.imageUrl);
  }

  setTitle = (event: Event) => (this.title = valueOf(event));
  setDescription = (event: Event) => (this.description = valueOf(event));

  /** On change, not input: a half-typed URL should not be requested. */
  setImageUrl = (event: Event) => {
    const value = valueOf(event);

    this.imageUrl = value.startsWith('https://') ? value : '';
  };

  /** The browser cannot show its message on an input in a closed section. */
  reveal = (event: Event) => {
    const details = (event.target as HTMLElement).closest('details');

    if (details) details.open = true;
  };

  <template>
    <details class="social-preview" open={{this.startsOpen}}>
      <summary>Social preview (optional)</summary>

      <div class="fields">
        <p class="hint">What apps show when someone shares the link. Apps cache previews, so changes
          can take time to appear.</p>

        <label>
          <span>Title</span>
          <input
            name="previewTitle"
            maxlength="200"
            value={{this.initial.title}}
            {{on "input" this.setTitle}}
          >
        </label>

        <label>
          <span>Description</span>
          <textarea
            name="previewDescription"
            maxlength="500"
            rows="2"
            value={{this.initial.description}}
            {{on "input" this.setDescription}}
          ></textarea>
        </label>

        <label>
          <span>Image URL</span>
          <input
            name="previewImageUrl"
            type="url"
            maxlength="2048"
            pattern="https://.+"
            title="An https:// URL"
            placeholder="https://"
            value={{this.initial.imageUrl}}
            {{on "change" this.setImageUrl}}
            {{on "invalid" this.reveal}}
          >
        </label>

        {{#if this.hasCard}}
          <div class="card" data-test-preview-card>
            {{#if this.imageUrl}}
              <img src={{this.imageUrl}} alt="" referrerpolicy="no-referrer">
            {{/if}}
            {{#if this.title}}
              <strong>{{this.title}}</strong>
            {{/if}}
            {{#if this.description}}
              <p>{{this.description}}</p>
            {{/if}}
          </div>
        {{/if}}
      </div>
    </details>

    <style scoped>
      .social-preview {
        flex-basis: 100%;
      }

      .social-preview summary {
        cursor: pointer;
      }

      .fields {
        display: grid;
        gap: var(--gap-2);
        padding-top: var(--padding-2);
      }

      .hint {
        margin: 0;
        opacity: 0.7;
      }

      .fields label {
        display: grid;
        gap: var(--gap-1);
      }

      .fields span {
        font-size: 0.75rem;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        opacity: 0.7;
      }

      .fields input,
      .fields textarea {
        width: 100%;
        padding: 0.5rem 1rem;
        border-radius: var(--radius);
        border: var(--border-width) var(--border-style) var(--border-color);
        background: var(--color-page-background);
        color: var(--color-text);
      }

      .fields textarea {
        font-family: inherit;
      }

      .card {
        display: grid;
        gap: var(--gap-1);
        max-width: 24rem;
        padding: var(--padding-2);
        border: var(--border-width) var(--border-style) var(--border-color);
        border-radius: var(--radius);
        overflow-wrap: anywhere;
      }

      .card img {
        width: 100%;
        max-height: 12rem;
        object-fit: cover;
      }

      .card p {
        margin: 0;
      }
    </style>
  </template>
}
