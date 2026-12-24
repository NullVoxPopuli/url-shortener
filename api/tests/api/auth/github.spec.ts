import { test } from '@japa/runner';
import { GithubDriver } from '@adonisjs/ally/drivers/github';
import type { ApiClient } from '@japa/api-client';
import { APP_ORIGIN, DOMAIN } from '#start/env';
import { setup } from '#tests/helpers';

/**
 * Stand in for GitHub's side of the login for the duration of one test.
 */
function stubGitHub() {
  let { accessDenied, stateMisMatch, hasError, user } = GithubDriver.prototype;

  Object.assign(GithubDriver.prototype, {
    accessDenied: () => false,
    stateMisMatch: () => false,
    hasError: () => false,
    user: async () => ({
      id: 987654,
      original: { login: 'invited-person' },
      token: { token: 'token' },
    }),
  });

  return () => {
    Object.assign(GithubDriver.prototype, { accessDenied, stateMisMatch, hasError, user });
  };
}

const callback = (client: ApiClient, returnTo?: string | string[]) =>
  client
    .get('/_/auth/callback/github')
    .header('Host', DOMAIN)
    .withSession(returnTo ? { returnTo } : {})
    .redirects(0);

test.group('Auth | GitHub', (group) => {
  setup(group);
  group.each.setup(() => stubGitHub());

  test('the login remembers the page to return to', async ({ client }) => {
    let response = await client
      .get('/_/auth/github')
      .qs({ return_to: '/join/abc' })
      .header('Host', DOMAIN)
      .redirects(0);

    response.assertStatus(302);
    response.assertSession('returnTo', '/join/abc');
  });

  test('the login returns to that page in the app', async ({ client }) => {
    let response = await callback(client, '/join/abc');

    response.assertStatus(302);
    response.assertHeader('location', `${APP_ORIGIN}/join/abc`);
    response.assertSessionMissing('returnTo');
  });

  test('the login never leaves the app', async ({ client }) => {
    for (let returnTo of [undefined, '//evil.com', '/\\evil.com', 'https://evil.com', ['/a']]) {
      let response = await callback(client, returnTo);

      response.assertStatus(302);
      response.assertHeader('location', APP_ORIGIN);
    }
  });
});
