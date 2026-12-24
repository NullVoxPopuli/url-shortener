import { Button } from 'nvp.ui';

import config from '#config';

import { OAuthLink } from '../oauth-link.gts';

const githubLoginUrl = config.authOrigin + '/_/auth/github';
const googleLoginUrl = config.authOrigin + '/_/auth/google';

<template>
  <main class="auth-page">
    <section class="auth-card surface">
      <div class="auth-heading">
        <h1>Signup</h1>
        <p>Create your account with GitHub or Google.</p>
      </div>

      <div class="auth-actions">
        <OAuthLink @href={{githubLoginUrl}}>
          <Button @variant="primary">Signup with GitHub</Button>
        </OAuthLink>
        <OAuthLink @href={{googleLoginUrl}}>
          <Button @variant="primary">Signup with Google</Button>
        </OAuthLink>
      </div>
    </section>
  </main>
</template>
