import { module, test } from 'qunit';
import { setupTest } from 'ember-qunit';

import config from '#config';

import type CurrentUserService from '#services/current-user';

const PERSONAL = 'aaaaaaaa-1111-2222-3333-444444444444';

module('Unit | Service | current-user', function (hooks) {
  setupTest(hooks);

  const { authOrigin } = config;

  hooks.afterEach(function () {
    config.authOrigin = authOrigin;
  });

  function respondWith(body: object) {
    // The fragment swallows the path that the service appends, so a real fetch gets this body.
    config.authOrigin = `data:application/json,${encodeURIComponent(JSON.stringify(body))}#`;
  }

  test('the user is available as soon as the load finishes', async function (assert) {
    respondWith({
      authenticated: true,
      user: { id: 1, name: 'me', isStaff: false, personalAccountId: PERSONAL, logins: ['github'], memberships: [] },
    });

    const currentUser = this.owner.lookup('service:current-user') as CurrentUserService;

    await currentUser.loadFromRoute();

    // The dashboard route reads this right after the load.
    // A false answer sends a signed-in user to the login page, and from there to the default account.
    assert.true(currentUser.isAuthenticated);
    assert.strictEqual(currentUser.personalAccountSlug, 'aaaaaaaa');
  });

  test('a signed-out visitor is not authenticated', async function (assert) {
    respondWith({ authenticated: false, user: null });

    const currentUser = this.owner.lookup('service:current-user') as CurrentUserService;

    await currentUser.loadFromRoute();

    assert.false(currentUser.isAuthenticated);
  });
});
