import { Button } from 'nvp.ui';

import config from '#config';

import { GitHubLink } from '../github-link.gts';

const githubLoginUrl = config.authOrigin + '/_/auth/github';

<template>
  <main class="auth-page">
    <section class="auth-card surface">
      <div class="auth-heading">
        <h1>Signup</h1>
        <p>Create your account with GitHub.</p>
      </div>

      <div class="auth-actions">
        <GitHubLink @href={{githubLoginUrl}}>
          <Button @variant="primary">Signup with GitHub</Button>
        </GitHubLink>
      </div>
    </section>
  </main>
</template>
