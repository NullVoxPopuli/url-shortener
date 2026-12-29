import { find, visit } from '@ember/test-helpers';
import { module, test } from 'qunit';
import { setupApplicationTest } from 'ember-qunit';

import { setupApi } from '#test-helpers/api';

module('Acceptance | narrow screen', function (hooks) {
  setupApplicationTest(hooks);

  const respond = setupApi(hooks);

  function setWidth(width: string) {
    document.querySelector<HTMLElement>('#ember-testing')?.style.setProperty('width', width);
  }

  hooks.beforeEach(() => setWidth('360px'));
  hooks.afterEach(() => setWidth(''));

  test('the login page does not scroll sideways', async function (assert) {
    respond('GET /_/auth/me', () => ({ body: { authenticated: false, user: null } }));

    await visit('/auth/login');

    const page = find('.ember-primitives__sticky-footer__wrapper');

    assert.true(Number(page?.clientWidth) <= 360, 'the page is as narrow as a phone');
    assert.strictEqual(page?.scrollWidth, page?.clientWidth);
  });
});
