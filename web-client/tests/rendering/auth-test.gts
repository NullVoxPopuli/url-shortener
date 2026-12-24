import { render } from '@ember/test-helpers';
import { module, test } from 'qunit';
import { setupRenderingTest } from 'ember-qunit';

import Login from '#app/routes/auth/login/+template.gts';
import Signup from '#app/routes/auth/signup/+template.gts';
import config from '#config';

module('Rendering | auth', function (hooks) {
  setupRenderingTest(hooks);

  test('login and signup go to the GitHub route on the auth origin', async function (assert) {
    const href = `${config.authOrigin}/_/auth/github`;

    await render(<template><Login /></template>);
    assert.dom('a').hasAttribute('href', href);

    await render(<template><Signup /></template>);
    assert.dom('a').hasAttribute('href', href);
  });
});
