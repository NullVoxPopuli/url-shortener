import env, { AUTH_ORIGIN } from '#start/env';
import { defineConfig, services } from '@adonisjs/ally';

const callbackBase = `${AUTH_ORIGIN}/_/auth/callback`;

const allyConfig = defineConfig({
  github: services.github({
    clientId: env.get('GITHUB_CLIENT_ID')!,
    clientSecret: env.get('GITHUB_CLIENT_SECRET')!,
    callbackUrl: `${callbackBase}/github`,
    scopes: ['read:user', 'user:email'],
  }),
});

export default allyConfig;

declare module '@adonisjs/ally/types' {
  interface SocialProviders extends InferSocialProviders<typeof allyConfig> {}
}
