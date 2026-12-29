import { render } from '@ember/test-helpers';
import { module, test } from 'qunit';
import { setupRenderingTest } from 'ember-qunit';

import { AppLinksForm } from '#app/routes/dashboard/domains/app-links-form.gts';
import { makeBilling, makeDomain } from '#test-helpers/fixtures';

const save = () => Promise.resolve();

module('Rendering | dashboard | AppLinksForm', function (hooks) {
  setupRenderingTest(hooks);

  test('saved apps are paused on a plan without app links', async function (assert) {
    const domain = makeDomain({ isVerified: true, iosAppIds: ['ABCDE12345.com.example.app'] });
    const pro = makeBilling({ planKey: 'pro', appLinks: true });
    const essentials = makeBilling({ planKey: 'essentials', appLinks: false });

    await render(
      <template><AppLinksForm @domain={{domain}} @billing={{pro}} @onSave={{save}} /></template>
    );
    assert.dom('summary').containsText('(on)');

    await render(
      <template>
        <AppLinksForm @domain={{domain}} @billing={{essentials}} @onSave={{save}} />
      </template>
    );
    assert.dom('summary').containsText('(paused)');
    assert.dom('.app-links').containsText('Links open in the browser');
    assert.dom('form').doesNotExist();
  });
});
