import { GitHubLogo } from 'nvp.ui/github-logo';

/**
 * From https://developers.google.com/identity/branding-guidelines
 * The guidelines do not allow another "G", other colors, or a colored button behind it.
 */
import googleLogo from './google-g.png';

import type { TOC } from '@ember/component/template-only';

export const GitHubMark: TOC<object> = <template><GitHubLogo class="provider-mark" /></template>;

export const GoogleMark: TOC<object> = <template>
  <img class="provider-mark" src={{googleLogo}} alt="" />
</template>;
