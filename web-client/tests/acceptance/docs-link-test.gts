import { click, visit } from '@ember/test-helpers';
import { module, test } from 'qunit';
import { setupApplicationTest } from 'ember-qunit';

import { setupApi } from '#test-helpers/api';

module('Acceptance | docs links', function (hooks) {
  setupApplicationTest(hooks);

  const respond = setupApi(hooks);

  test('the browser follows them, not the router', async function (assert) {
    respond('GET /_/auth/me', () => ({ body: { authenticated: false, user: null } }));

    await visit('/');

    const handledByRouter: boolean[] = [];

    // Runs after the router's listener, and keeps the test page open
    const stop = (event: Event) => {
      handledByRouter.push(event.defaultPrevented);
      event.preventDefault();
    };

    window.addEventListener('click', stop);

    try {
      await click('a[href="/docs"]');
      await click('a[href="/docs/privacy"]');
    } finally {
      window.removeEventListener('click', stop);
    }

    assert.deepEqual(handledByRouter, [false, false]);
  });
});
