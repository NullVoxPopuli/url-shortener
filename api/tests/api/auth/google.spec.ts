import { test } from '@japa/runner';
import { GoogleDriver } from '@adonisjs/ally/drivers/google';
import type { ApiClient } from '@japa/api-client';
import Account from '#models/account';
import AccountMembership from '#models/account_membership';
import User from '#models/user';
import { APP_ORIGIN, AUTH_ORIGIN, DOMAIN } from '#start/env';
import { setup } from '#tests/helpers';

/**
 * The database keeps its rows between tests, so each test logs in as
 * another person. The id is longer than a number can hold, as real ones are.
 */
let logins = 0;
let googleId: string;
let profile: { id?: string; name?: string };

/**
 * Stand in for Google's side of the login for the duration of one test.
 */
function stubGoogle() {
  let { accessDenied, stateMisMatch, hasError, user } = GoogleDriver.prototype;

  googleId = `1101694844743862763${++logins}0`;
  profile = { id: googleId, name: 'Invited Person' };

  Object.assign(GoogleDriver.prototype, {
    accessDenied: () => false,
    stateMisMatch: () => false,
    hasError: () => false,
    user: async () => profile,
  });

  return () => {
    Object.assign(GoogleDriver.prototype, { accessDenied, stateMisMatch, hasError, user });
  };
}

const callback = (client: ApiClient, returnTo?: string) =>
  client
    .get('/_/auth/callback/google')
    .header('Host', DOMAIN)
    .withSession(returnTo ? { returnTo } : {})
    .redirects(0);

test.group('Auth | Google', (group) => {
  setup(group);
  group.each.setup(() => stubGoogle());

  test('the login goes to Google and asks only for the profile', async ({ client, assert }) => {
    let response = await client
      .get('/_/auth/google')
      .qs({ return_to: '/join/abc' })
      .header('Host', DOMAIN)
      .redirects(0);

    response.assertStatus(302);
    response.assertSession('returnTo', '/join/abc');

    let url = new URL(response.header('location')!);

    assert.equal(url.origin, 'https://accounts.google.com');
    assert.equal(url.searchParams.get('redirect_uri'), `${AUTH_ORIGIN}/_/auth/callback/google`);
    assert.equal(
      url.searchParams.get('scope'),
      'openid https://www.googleapis.com/auth/userinfo.profile'
    );
  });

  test('the first login creates a user with a personal account', async ({ client, assert }) => {
    let response = await callback(client, '/join/abc');

    response.assertStatus(302);
    response.assertHeader('location', `${APP_ORIGIN}/join/abc`);

    let user = await User.findByOrFail({ oauth_google_id: googleId });
    let account = await Account.findOrFail(user.account_id);
    let memberships = await AccountMembership.query().where('user_id', user.id);

    assert.equal(user.name, 'Invited Person');
    assert.isNull(user.oauth_github_id);
    assert.isTrue(Boolean(account.isPersonal));
    assert.lengthOf(memberships, 1);
    assert.equal(memberships[0].role, 'admin');
  });

  test('a later login finds the same user', async ({ client, assert }) => {
    await callback(client);
    await callback(client);

    assert.lengthOf(await User.query().where('oauth_google_id', googleId), 1);
  });

  test('ids that differ only in the last digit are different users', async ({ client, assert }) => {
    await callback(client);
    profile.id = googleId.slice(0, -1) + '5';
    await callback(client);

    let first = await User.findByOrFail({ oauth_google_id: googleId });
    let second = await User.findByOrFail({ oauth_google_id: profile.id });

    assert.notEqual(first.id, second.id);
  });

  test('a profile without a name can log in', async ({ client, assert }) => {
    delete profile.name;

    let response = await callback(client);

    response.assertStatus(302);

    let user = await User.findByOrFail({ oauth_google_id: googleId });

    assert.equal(user.name, 'Google user');
  });

  test('a profile without an id cannot log in', async ({ client, assert }) => {
    profile = { name: 'Person Without Id' };

    let response = await callback(client);

    response.assertStatus(500);
    assert.isNull(await User.findBy({ name: 'Person Without Id' }));
  });
});
