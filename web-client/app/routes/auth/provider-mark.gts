import { GitHubLogo } from 'nvp.ui/github-logo';

/**
 * From https://developers.google.com/identity/branding-guidelines
 * The guidelines do not allow another "G", other colors, or a colored button behind it.
 */
import googleLogo from './google-g.png';

import type { TOC } from '@ember/component/template-only';
import type { LoginProvider } from '#services/current-user';

const isGoogle = (provider: LoginProvider) => provider === 'google';

export const ProviderMark: TOC<{ Args: { provider: LoginProvider } }> = <template>
  {{#if (isGoogle @provider)}}
    <img class="provider-mark" src={{googleLogo}} alt="" />
  {{else}}
    <GitHubLogo class="provider-mark" />
  {{/if}}

  <style scoped>
    /* With the element, to win over the text size that nvp.ui gives its logos */
    :is(svg, img).provider-mark {
      display: block;
      width: 1.25rem;
      height: 1.25rem;
    }
  </style>
</template>;
