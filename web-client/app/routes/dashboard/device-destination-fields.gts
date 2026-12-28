import { uniqueId } from '@ember/helper';

import type { TOC } from '@ember/component/template-only';

interface Signature {
  Args: {
    iosUrl?: string | null;
    androidUrl?: string | null;
  };
}

/**
 * The inputs `iosUrl` and `androidUrl`, for a form that makes or edits a link.
 */
export const DeviceDestinationFields: TOC<Signature> = <template>
  {{#let (uniqueId) as |helpId|}}
    <fieldset class="device-destinations">
      <legend>Destinations by device (optional)</legend>

      <label>
        <span>iOS</span>
        <input
          name="iosUrl"
          type="url"
          placeholder="https://apps.apple.com/..."
          value={{@iosUrl}}
          aria-describedby={{helpId}}
        >
      </label>
      <label>
        <span>Android</span>
        <input
          name="androidUrl"
          type="url"
          placeholder="https://play.google.com/..."
          value={{@androidUrl}}
          aria-describedby={{helpId}}
        >
      </label>

      <p id={{helpId}}>Any web address works, including an app store page. Most iPads
        identify as a Mac, so they go to the main destination.</p>
    </fieldset>
  {{/let}}

  <style scoped>
    .device-destinations {
      display: flex;
      flex-wrap: wrap;
      gap: var(--gap-2);
      min-width: 0;
      margin: 0;
      padding: 0;
      border: none;
    }

    .device-destinations legend {
      padding: 0 0 var(--gap-1);
      font-size: 0.85rem;
    }

    .device-destinations label {
      flex: 1 1 14rem;
      display: grid;
      gap: var(--gap-1);
    }

    /* The edit form makes its labels uppercase, which would give "IOS". */
    .device-destinations label span {
      font-size: 0.75rem;
      text-transform: none;
      letter-spacing: normal;
      opacity: 0.7;
    }

    .device-destinations input {
      width: 100%;
      padding: 0.5rem 1rem;
      border-radius: var(--radius);
      border: var(--border-width) var(--border-style) var(--border-color);
      background: var(--color-page-background);
      color: var(--color-text);
    }

    .device-destinations p {
      flex-basis: 100%;
      margin: 0;
      font-size: 0.85rem;
      opacity: 0.7;
    }
  </style>
</template>;
