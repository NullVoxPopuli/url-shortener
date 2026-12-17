import { Button } from 'nvp.ui';

import config from '#config';

const logoutUrl = config.authOrigin + '/_/auth/logout';

<template>
  <main class="auth-page">
    <section class="auth-card surface">
      <div class="auth-heading">
        <h1>Logout</h1>
        <p>End your current OAuth session.</p>
      </div>

      <div class="auth-actions">
        <form method="post" action={{logoutUrl}}>
          <Button type="submit" @variant="secondary">Logout</Button>
        </form>
      </div>
    </section>
  </main>
</template>
