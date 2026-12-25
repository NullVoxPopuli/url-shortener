import { Button } from 'nvp.ui';

import config from '#config';

import { OAuthLink } from './oauth-link.gts';
import { ProviderMark } from './provider-mark.gts';

import type { TOC } from '@ember/component/template-only';

const githubUrl = config.authOrigin + '/_/auth/github';
const googleUrl = config.authOrigin + '/_/auth/google';

export const OAuthButtons: TOC<{ Args: { action: string } }> = <template>
  <div class="oauth-buttons">
    <OAuthLink @href={{githubUrl}}>
      <Button class="oauth-button">
        <:start><ProviderMark @provider="github" /></:start>
        <:text>{{@action}} with GitHub</:text>
      </Button>
    </OAuthLink>
    <OAuthLink @href={{googleUrl}}>
      <Button class="oauth-button">
        <:start><ProviderMark @provider="google" /></:start>
        <:text>{{@action}} with Google</:text>
      </Button>
    </OAuthLink>
  </div>

  <style scoped>
    .oauth-buttons {
      display: flex;
      flex-wrap: wrap;
      gap: 1rem;
      justify-content: center;
      padding: 1rem;
    }

    /* Google allows its logo only on a plain button, and the other logins must not stand out more */
    button.oauth-button {
      align-items: center;
      border-color: #747775;
      background: #fff;
      color: #1f1f1f;
    }

    /* The site chrome makes every span white */
    button.oauth-button span {
      color: inherit;
    }
  </style>
</template>;
