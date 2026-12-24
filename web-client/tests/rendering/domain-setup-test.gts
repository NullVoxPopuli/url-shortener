import { click, render } from '@ember/test-helpers';
import { module, test } from 'qunit';
import { setupRenderingTest } from 'ember-qunit';

import { DomainSetup } from '#app/routes/dashboard/domains/domain-setup.gts';
import { makeDomain } from '#test-helpers/fixtures';

import type { CustomDomain } from '#app/data/types';

module('Rendering | dashboard | DomainSetup', function (hooks) {
  setupRenderingTest(hooks);

  test('shows the CNAME record and checks the domain', async function (assert) {
    const domain = makeDomain();
    const check = (checked: CustomDomain) => assert.step(checked.hostname);

    await render(
      <template><DomainSetup @domain={{domain}} @isWorking={{false}} @onCheck={{check}} /></template>
    );

    assert.dom('dl').containsText('CNAME');
    assert.dom('dl').containsText('links.example.com');
    assert.dom('dl').containsText('glimdown2-9f3a1c7e.domains.nvp.gg');

    await click('button');

    assert.verifySteps(['links.example.com']);
  });
});
