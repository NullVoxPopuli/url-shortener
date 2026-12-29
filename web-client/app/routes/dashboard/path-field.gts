import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { uniqueId } from '@ember/helper';

interface Signature {
  Args: {
    /** The custom domain that the path goes on. */
    domain: string;
    value?: string | null;
    /** Why the api refused the path. */
    error?: string | null;
  };
}

/**
 * The input for a link's custom path, with the URL it makes.
 */
export class PathField extends Component<Signature> {
  // The create form and the edit form can both be on the page.
  previewId = uniqueId();
  errorId = uniqueId();

  @tracked typed: { over: string | null | undefined; text: string } | null = null;

  /**
   * What the input shows. A new `@value`, for another link, replaces
   * the typed text.
   */
  get path() {
    const { typed } = this;
    const { value } = this.args;

    return (typed && typed.over === value ? typed.text : (value ?? '')).trim();
  }

  update = (event: Event) => {
    this.typed = {
      over: this.args.value,
      text: (event.currentTarget as HTMLInputElement).value,
    };
  };

  <template>
    <div class="path-field">
      <label>
        <span>Custom path (optional)</span>
        <input
          name="path"
          value={{@value}}
          maxlength="128"
          autocapitalize="none"
          autocomplete="off"
          spellcheck="false"
          placeholder="spring"
          aria-invalid={{if @error "true"}}
          aria-describedby="{{this.previewId}} {{this.errorId}}"
          {{on "input" this.update}}
        >
      </label>
      <p id={{this.previewId}} class="preview">
        {{#if this.path}}
          Your link: https://{{@domain}}/{{this.path}}
        {{else}}
          Empty: the link gets a generated code.
        {{/if}}
      </p>
      <p id={{this.errorId}} class="error" role="alert">{{@error}}</p>
    </div>

    <style scoped>
      .path-field label {
        display: grid;
        gap: var(--gap-1);
      }

      .path-field span {
        font-size: 0.75rem;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        opacity: 0.7;
      }

      .path-field input {
        width: 100%;
        padding: 0.5rem 1rem;
        border-radius: var(--radius);
        border: var(--border-width) var(--border-style) var(--border-color);
        background: var(--color-page-background);
        color: var(--color-text);
      }

      .path-field p {
        margin: var(--gap-1) 0 0;
        font-size: 0.85rem;
        overflow-wrap: anywhere;
      }

      .path-field .error {
        color: var(--color-danger);
      }

      .path-field .error:empty {
        display: none;
      }
    </style>
  </template>
}
