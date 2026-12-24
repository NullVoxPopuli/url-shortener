import { test } from '@japa/runner';
import { GithubDriver } from '@adonisjs/ally/drivers/github';
import { GoogleDriver } from '@adonisjs/ally/drivers/google';
import type { ApiClient } from '@japa/api-client';
import AccountMembership from '#models/account_membership';
import User from '#models/user';
import { glimdownOwner, STAFF_GITHUB_IDS } from '#consts';
import { APP_ORIGIN, DOMAIN } from '#start/env';
import { createNewAccount } from '#tests/db';
import { setup } from '#tests/helpers';

const PAGE = '/abc/logins';

/**
 * Stand in for the provider's side for the duration of one test.
 */
function stub(driver: { prototype: object }, user: object) {
  let original = Object.getOwnPropertyDescriptors(driver.prototype);

  Object.assign(driver.prototype, {
    accessDenied: () => false,
    stateMisMatch: () => false,
    hasError: () => false,
    user: async () => user,
  });

  return () => {
    for (let name of ['accessDenied', 'stateMisMatch', 'hasError', 'user']) {
      Reflect.deleteProperty(driver.prototype, name);
      if (original[name]) Object.defineProperty(driver.prototype, name, original[name]);
    }
  };
}

/**
 * The database keeps its rows between tests, so each id is used once.
 */
let ids = 0;
const newGoogleId = () => `2201694844743862763${++ids}0`;

const start = (client: ApiClient, provider: string) =>
  client
    .post(`/_/auth/connect/${provider}`)
    .form({ return_to: PAGE })
    .header('Host', DOMAIN)
    .redirects(0);

const callback = (client: ApiClient, provider: string, user: User, connectTo = user.id) =>
  client
    .get(`/_/auth/callback/${provider}`)
    .header('Host', DOMAIN)
    .withSession({ returnTo: PAGE, connectTo })
    .withGuard('web')
    .loginAs(user)
    .redirects(0);

async function githubUser() {
  let { user } = await createNewAccount();

  user.oauth_github_id = `55500${++ids}`;
  await user.save();

  return user;
}

test.group('Auth | connect a login', (group) => {
  setup(group);

  test('it goes to the provider and remembers the user', async ({ client, assert }) => {
    let user = await githubUser();
    let response = await start(client, 'google').withGuard('web').loginAs(user);

    response.assertStatus(302);
    response.assertSession('connectTo', user.id);
    response.assertSession('returnTo', PAGE);
    assert.match(response.header('location')!, /^https:\/\/accounts\.google\.com/);
  });

  test('it needs a session', async ({ client }) => {
    let response = await start(client, 'google');

    response.assertHeader('location', `${APP_ORIGIN}/auth/login`);
    response.assertSessionMissing('connectTo');
  });

  test('a link from another site cannot start it', async ({ client }) => {
    let response = await client
      .get('/_/auth/connect/google')
      .header('Host', DOMAIN)
      .withGuard('web')
      .loginAs(await githubUser())
      .redirects(0);

    response.assertStatus(404);
  });

  test('a normal login forgets a connection that never finished', async ({ client }) => {
    let response = await client
      .get('/_/auth/google')
      .header('Host', DOMAIN)
      .withSession({ connectTo: 'someone' })
      .redirects(0);

    response.assertSessionMissing('connectTo');
  });

  test('both logins then open the same user', async ({ client, assert, cleanup }) => {
    let id = newGoogleId();
    let user = await githubUser();
    let githubId = user.oauth_github_id;

    cleanup(stub(GoogleDriver, { id, name: 'Other Name' }));

    let response = await callback(client, 'google', user);

    response.assertHeader('location', `${APP_ORIGIN}${PAGE}`);
    response.assertSessionMissing('connectTo');

    let found = await User.query().where('oauth_google_id', id);

    assert.lengthOf(found, 1);
    assert.equal(found[0].id, user.id);
    assert.equal(found[0].oauth_github_id, githubId);
    assert.equal(found[0].name, user.name);

    let login = await client
      .get('/_/auth/callback/google')
      .header('Host', DOMAIN)
      .withSession({})
      .redirects(0);

    login.assertStatus(302);
    assert.lengthOf(await User.query().where('oauth_google_id', id), 1);

    let me = await client.get('/_/auth/me').header('Host', DOMAIN).withGuard('web').loginAs(user);

    assert.deepEqual(me.body().user.logins, ['github', 'google']);
  });

  test('connecting it again changes nothing', async ({ client, assert, cleanup }) => {
    let user = await githubUser();

    cleanup(stub(GoogleDriver, { id: newGoogleId(), name: 'Me' }));

    for (let attempt of ['first', 'second']) {
      let response = await callback(client, 'google', user);

      assert.equal(response.header('location'), `${APP_ORIGIN}${PAGE}`, attempt);
    }
  });

  test('the login of another user stays with that user', async ({ client, assert, cleanup }) => {
    let id = newGoogleId();
    let owner = await githubUser();
    let user = await githubUser();

    owner.oauth_google_id = id;
    await owner.save();
    cleanup(stub(GoogleDriver, { id, name: 'Me' }));

    let response = await callback(client, 'google', user);

    response.assertHeader('location', `${APP_ORIGIN}${PAGE}?login_error=taken`);

    await owner.refresh();
    await user.refresh();
    assert.equal(owner.oauth_google_id, id);
    assert.isNull(user.oauth_google_id);
  });

  test('a second login of one provider does not replace the first', async ({
    client,
    assert,
    cleanup,
  }) => {
    let first = newGoogleId();
    let user = await githubUser();

    user.oauth_google_id = first;
    await user.save();
    cleanup(stub(GoogleDriver, { id: newGoogleId(), name: 'Me' }));

    let response = await callback(client, 'google', user);

    response.assertHeader('location', `${APP_ORIGIN}${PAGE}?login_error=has_another`);
    await user.refresh();
    assert.equal(user.oauth_google_id, first);
  });

  test('it stops when the session is now of another user', async ({ client, assert, cleanup }) => {
    let id = newGoogleId();
    let user = await githubUser();
    let other = await githubUser();

    cleanup(stub(GoogleDriver, { id, name: 'Me' }));

    let response = await callback(client, 'google', other, user.id);

    response.assertTextIncludes('unable to verify');
    assert.isNull(await User.findBy({ oauth_google_id: id }));
  });

  test('a Google user can connect GitHub, and staff get their powers', async ({
    client,
    assert,
    cleanup,
  }) => {
    let { user } = await createNewAccount();
    let [githubId] = STAFF_GITHUB_IDS;

    // Another test logs in with this id
    await User.query().where('oauth_github_id', githubId).update({ oauth_github_id: null });
    user.oauth_google_id = newGoogleId();
    await user.save();
    cleanup(stub(GithubDriver, { id: Number(githubId), original: { login: 'me' } }));

    let response = await callback(client, 'github', user);

    response.assertHeader('location', `${APP_ORIGIN}${PAGE}`);
    await user.refresh();
    assert.equal(user.oauth_github_id, githubId);
    assert.isTrue(user.isStaff);
    assert.isNotNull(
      await AccountMembership.query()
        .where('user_id', user.id)
        .where('account_id', glimdownOwner.id)
        .first()
    );
  });
});
