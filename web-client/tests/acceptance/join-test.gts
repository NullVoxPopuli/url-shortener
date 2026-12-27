import { click, currentURL, visit } from '@ember/test-helpers';
import { module, test } from 'qunit';
import { setupApplicationTest } from 'ember-qunit';

import config from '#config';
import { setupApi } from '#test-helpers/api';

const keepsInvitation = '?return_to=%2Fjoin%2Fabc';

function assertLoginLinks(assert: Assert, query = '') {
  for (const provider of ['github', 'google']) {
    const href = `${config.authOrigin}/_/auth/${provider}${query}`;

    assert.dom(`.oauth-link[href="${href}"]`).exists();
  }
}

module('Acceptance | join', function (hooks) {
  setupApplicationTest(hooks);

  const respond = setupApi(hooks);

  test('the login keeps the invitation of a visitor without a session', async function (assert) {
    respond('GET /_/auth/me', () => ({ body: { authenticated: false, user: null } }));

    await visit('/join/abc');

    assert.strictEqual(currentURL(), '/auth/login?return_to=%2Fjoin%2Fabc');
    assertLoginLinks(assert, keepsInvitation);

    await click('a[href^="/auth/signup"]');

    assert.dom('h1').hasText('Signup');
    assertLoginLinks(assert, keepsInvitation);
  });

  test('a normal login has no page to return to', async function (assert) {
    respond('GET /_/auth/me', () => ({ body: { authenticated: false, user: null } }));

    await visit('/auth/login');

    assertLoginLinks(assert);
  });
});
