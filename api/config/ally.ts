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
  google: services.google({
    clientId: env.get('GOOGLE_CLIENT_ID')!,
    clientSecret: env.get('GOOGLE_CLIENT_SECRET')!,
    callbackUrl: `${callbackBase}/google`,
    // No email scope: we don't use or store the email address
    scopes: ['openid', 'userinfo.profile'],
  }),
});

export default allyConfig;

declare module '@adonisjs/ally/types' {
  interface SocialProviders extends InferSocialProviders<typeof allyConfig> {}
}
