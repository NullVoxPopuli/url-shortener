import { Button } from 'nvp.ui';

import config from '#config';

import { OAuthLink } from './oauth-link.gts';
import { GitHubMark, GoogleMark } from './provider-marks.gts';

import type { TOC } from '@ember/component/template-only';

const githubUrl = config.authOrigin + '/_/auth/github';
const googleUrl = config.authOrigin + '/_/auth/google';

export const OAuthButtons: TOC<{ Args: { action: string } }> = <template>
  <div class="auth-actions">
    <OAuthLink @href={{githubUrl}}>
      <Button>
        <:start><GitHubMark /></:start>
        <:text>{{@action}} with GitHub</:text>
      </Button>
    </OAuthLink>
    <OAuthLink @href={{googleUrl}}>
      <Button>
        <:start><GoogleMark /></:start>
        <:text>{{@action}} with Google</:text>
      </Button>
    </OAuthLink>
  </div>
</template>;
