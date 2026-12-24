import { render } from '@ember/test-helpers';
import { module, test } from 'qunit';
import { setupRenderingTest } from 'ember-qunit';

import Login from '#app/routes/auth/login/+template.gts';
import Signup from '#app/routes/auth/signup/+template.gts';
import config from '#config';

module('Rendering | auth', function (hooks) {
  setupRenderingTest(hooks);

  test('login and signup go to the GitHub and Google routes on the auth origin', async function (assert) {
    const github = `${config.authOrigin}/_/auth/github`;
    const google = `${config.authOrigin}/_/auth/google`;

    await render(<template><Login /></template>);
    assert.dom('.oauth-link:nth-of-type(1)').hasAttribute('href', github);
    assert.dom('.oauth-link:nth-of-type(2)').hasAttribute('href', google);

    await render(<template><Signup /></template>);
    assert.dom('.oauth-link:nth-of-type(1)').hasAttribute('href', github);
    assert.dom('.oauth-link:nth-of-type(2)').hasAttribute('href', google);
  });
});
