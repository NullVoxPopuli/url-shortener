import { visit } from '@ember/test-helpers';
import { module, test } from 'qunit';
import { setupApplicationTest } from 'ember-qunit';

import config from '#config';
import { setupApi } from '#test-helpers/api';

const ACCOUNT = 'aaaaaaaa-0000-4000-8000-000000000001';

module('Acceptance | logins', function (hooks) {
  setupApplicationTest(hooks);

  const respond = setupApi(hooks);

  function loginWith(logins: string[]) {
    const memberships = [
      { accountId: ACCOUNT, accountName: 'someone', isPersonal: true, role: 'admin' },
    ];

    respond('GET /_/auth/me', () => ({
      body: {
        authenticated: true,
        user: { id: 'u', name: 'someone', personalAccountId: ACCOUNT, logins, memberships },
      },
    }));
  }

  test('a GitHub user can connect Google', async function (assert) {
    loginWith(['github']);

    await visit('/aaaaaaaa/logins');

    assert.dom('[data-test-login=github]').includesText('Connected');
    assert.dom('[data-test-login=github] form').doesNotExist();
    assert
      .dom('[data-test-login=google] form')
      .hasAttribute('method', 'post')
      .hasAttribute('action', `${config.authOrigin}/_/auth/connect/google`);
    assert.dom('[data-test-login=google] [name=return_to]').hasValue('/aaaaaaaa/logins');
    assert.dom('[role=alert]').doesNotExist();
  });

  test('nothing is left to connect with both', async function (assert) {
    loginWith(['github', 'google']);

    await visit('/aaaaaaaa/logins');

    assert.dom('[data-test-login] form').doesNotExist();
  });

  test('it says why a login was not connected', async function (assert) {
    loginWith(['github']);

    await visit('/aaaaaaaa/logins?login_error=taken');

    assert.dom('[role=alert]').includesText('already belongs to another user');
    assert.dom('[data-test-login=google] [name=return_to]').hasValue('/aaaaaaaa/logins');
  });

  test('its styles stay out of the navigation', async function (assert) {
    loginWith(['github']);

    await visit('/aaaaaaaa/logins');

    assert.dom('nav li').hasStyle({ display: 'list-item', paddingLeft: '0px' });
  });
});
