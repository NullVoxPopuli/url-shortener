import { clearRender, click, findAll, render, waitUntil } from '@ember/test-helpers';
import { module, test } from 'qunit';
import { setupRenderingTest } from 'ember-qunit';

import { DomainSetup } from '#app/routes/dashboard/domains/domain-setup.gts';
import { makeDomain } from '#test-helpers/fixtures';

import type { CustomDomain } from '#app/data/types';

module('Rendering | dashboard | DomainSetup', function (hooks) {
  setupRenderingTest(hooks);

  const noop = () => {};
  const statuses = () =>
    findAll('[role="listitem"]').map((step) => step.getAttribute('data-status'));

  test('a new domain shows the CNAME record and waits for DNS', async function (assert) {
    const domain = makeDomain();
    const check = (checked: CustomDomain) => assert.step(checked.hostname);

    await render(
      <template>
        <DomainSetup
          @domain={{domain}}
          @isWorking={{false}}
          @wasChecked={{false}}
          @onCheck={{check}}
          @autoCheckEvery={{30000}}
          @onAutoCheck={{noop}}
        />
      </template>
    );

    assert.deepEqual(statuses(), ['complete', 'current', 'incomplete', 'incomplete']);
    assert.dom('[role="status"]').doesNotExist();
    assert.dom('dl').containsText('CNAME');
    assert.dom('dl').containsText('links.example.com');
    assert.dom('dl').containsText('glimdown2-9f3a1c7e.domains.nvp.gg');

    await click('button');

    assert.verifySteps(['links.example.com']);
  });

  test('a check without the record says so', async function (assert) {
    const domain = makeDomain();

    await render(
      <template>
        <DomainSetup
          @domain={{domain}}
          @isWorking={{false}}
          @wasChecked={{true}}
          @onCheck={{noop}}
          @autoCheckEvery={{30000}}
          @onAutoCheck={{noop}}
        />
      </template>
    );

    assert.dom('[role="status"]').hasText('Not found yet');
    assert.dom('dl').exists();
  });

  test('correct DNS moves on to the certificate', async function (assert) {
    const domain = makeDomain({ isDnsVerified: true });

    await render(
      <template>
        <DomainSetup
          @domain={{domain}}
          @isWorking={{false}}
          @wasChecked={{true}}
          @onCheck={{noop}}
          @autoCheckEvery={{30000}}
          @onAutoCheck={{noop}}
        />
      </template>
    );

    assert.deepEqual(statuses(), ['complete', 'complete', 'current', 'incomplete']);
    assert.dom('dl').doesNotExist();
  });

  test('checks on its own until it is removed', async function (assert) {
    const domain = makeDomain();
    const checked: CustomDomain[] = [];
    const autoCheck = (value: CustomDomain) => checked.push(value);

    await render(
      <template>
        <DomainSetup
          @domain={{domain}}
          @isWorking={{false}}
          @wasChecked={{false}}
          @onCheck={{noop}}
          @autoCheckEvery={{10}}
          @onAutoCheck={{autoCheck}}
        />
      </template>
    );
    await waitUntil(() => checked.length >= 2);

    assert.strictEqual(checked[0], domain);

    await clearRender();

    const { length } = checked;

    await new Promise((resolve) => setTimeout(resolve, 50));

    assert.strictEqual(checked.length, length);
  });
});
