import { OAuthButtons } from '../oauth-buttons.gts';

<template>
  <main class="auth-page">
    <section class="auth-card surface">
      <div class="auth-heading">
        <h1>Signup</h1>
        <p>Create your account with GitHub or Google.</p>
      </div>

      <OAuthButtons @action="Signup" />
    </section>
  </main>
</template>
