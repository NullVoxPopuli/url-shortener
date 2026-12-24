import { Button } from 'nvp.ui';

import config from '#config';

import { GitHubLink } from '../github-link.gts';

const githubLoginUrl = config.authOrigin + '/_/auth/github';

<template>
  <main class="auth-page">
    <section class="auth-card surface">
      <div class="auth-heading">
        <h1>Login</h1>
        <p>Continue with GitHub to access billing and account-managed links.</p>
      </div>

      <div class="auth-actions">
        <GitHubLink @href={{githubLoginUrl}}>
          <Button @variant="primary">Login with GitHub</Button>
        </GitHubLink>
      </div>
    </section>
  </main>
</template>
