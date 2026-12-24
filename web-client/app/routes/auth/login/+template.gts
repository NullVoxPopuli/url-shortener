import { OAuthButtons } from '../oauth-buttons.gts';

<template>
  <main class="auth-page">
    <section class="auth-card surface">
      <div class="auth-heading">
        <h1>Login</h1>
        <p>Continue with GitHub or Google to access billing and account-managed links.</p>
      </div>

      <OAuthButtons @action="Login" />
    </section>
  </main>
</template>
