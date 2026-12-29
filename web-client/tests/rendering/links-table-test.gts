import { tracked } from '@glimmer/tracking';
import { click, render, rerender, waitUntil } from '@ember/test-helpers';
import { module, test } from 'qunit';
import { setupRenderingTest } from 'ember-qunit';

import { setupTabster } from 'ember-primitives/tabster';

import { LinksTable } from '#app/routes/dashboard/links-table.gts';
import { makeLink } from '#test-helpers/fixtures';

import type { Link } from '#app/data/types';

module('Rendering | dashboard | LinksTable', function (hooks) {
  setupRenderingTest(hooks);

  hooks.beforeEach(function () {
    return setupTabster(this);
  });

  test('empty state', async function (assert) {
    const links: Link[] = [];

    await render(
      <template><LinksTable @links={{links}} @watermark={{true}} /></template>
    );

    assert.dom('tbody').doesNotExist();
    assert.dom('.nvp__table__empty').hasText('No links yet.');
  });

  test('rows show the short link, visits, and details', async function (assert) {
    const links = [
      makeLink({ visits: 7 }),
      makeLink({ id: 'link-2', shortUrl: 'https://nvp.local/xyz' }),
    ];

    await render(
      <template><LinksTable @links={{links}} @watermark={{true}} /></template>
    );

    assert.dom('tbody tr').exists({ count: 2 });
    assert.dom('a[href="https://nvp.local/abc123"]').exists();
    assert.dom('tbody').containsText('7');

    // original URL is tucked into the per-row details
    assert
      .dom('a[href="https://example.com/a/very/long/path"]')
      .exists({ count: 2 });
  });

  test('a link with device destinations is marked, with the URLs in its details', async function (assert) {
    const links = [makeLink({ iosUrl: 'https://example.com/ios' })];

    await render(
      <template><LinksTable @links={{links}} @watermark={{true}} /></template>
    );

    assert.dom('[data-test-ios]').hasText('iOS');
    assert.dom('[data-test-android]').doesNotExist();
    assert.dom('.link-details a[href="https://example.com/ios"]').exists();
  });

  test('no Actions column without @onDelete', async function (assert) {
    const links = [makeLink()];

    await render(
      <template><LinksTable @links={{links}} @watermark={{true}} /></template>
    );

    assert.dom('thead').doesNotContainText('Actions');
    assert.dom('tbody button').doesNotExist();
  });

  test('@onDelete adds a Delete button that receives the link', async function (assert) {
    const links = [makeLink()];
    const onDelete = (link: Link) => assert.step(`delete:${link.id}`);

    await render(
      <template>
        <LinksTable
          @links={{links}}
          @watermark={{true}}
          @onDelete={{onDelete}}
        />
      </template>
    );

    assert.dom('thead').containsText('Actions');

    await click('tbody button');
    assert.verifySteps([], 'the first click only asks');

    await click('[data-confirm]');
    assert.verifySteps(['delete:link-1']);
  });

  test('the confirm step stays open while the delete runs', async function (assert) {
    class State {
      @tracked isDeleting = false;
    }

    const state = new State();
    const links = [makeLink()];
    const { promise, reject } = Promise.withResolvers<void>();
    const onDelete = () => {
      state.isDeleting = true;

      return promise;
    };

    await render(
      <template>
        <LinksTable
          @links={{links}}
          @watermark={{true}}
          @onDelete={{onDelete}}
          @isDeleting={{state.isDeleting}}
        />
      </template>
    );

    await click('.delete-button');

    // Not awaited, because the click settles only after the request does.
    const confirmed = click('[data-confirm]');

    await waitUntil(() => state.isDeleting);
    await rerender();

    assert.dom('[aria-live]').hasText('Working…');

    state.isDeleting = false;
    reject(new Error('the server refused'));
    await confirmed;

    assert.dom('[data-confirm]').doesNotExist('a failed delete does not show "Done"');
    assert.dom('.delete-button').exists();
  });

  test('a link on an inactive domain says it does not redirect', async function (assert) {
    const links = [makeLink(), makeLink({ id: 'link-2', isActive: false })];

    await render(
      <template><LinksTable @links={{links}} @watermark={{true}} /></template>
    );

    assert.dom('tbody tr:nth-child(1) [data-test-inactive]').doesNotExist();
    assert
      .dom('tbody tr:nth-child(2) [data-test-inactive]')
      .containsText('Inactive')
      .containsText('does not redirect');
  });

  test('a link on a domain that is not set up has a warning', async function (assert) {
    const links = [
      makeLink(),
      makeLink({ id: 'link-2', domain: 'go.example.com', isDomainReady: false }),
      makeLink({ id: 'link-3', isActive: false, isDomainReady: false }),
    ];

    await render(
      <template><LinksTable @links={{links}} @watermark={{true}} /></template>
    );

    assert.dom('[data-test-not-ready]').exists({ count: 1 });
    assert
      .dom('tbody tr:nth-child(2) [data-test-not-ready]')
      .containsText('Not live yet')
      .containsText('go.example.com is not set up');
  });

  test('a link the user cannot change has no Edit or Delete', async function (assert) {
    const links = [makeLink(), makeLink({ id: 'link-2', canChange: false })];
    const onDelete = (link: Link) => assert.step(`delete:${link.id}`);

    await render(
      <template>
        <LinksTable
          @links={{links}}
          @watermark={{true}}
          @onDelete={{onDelete}}
        />
      </template>
    );

    assert.dom('tbody tr:nth-child(1) .delete-button').exists();
    assert.dom('tbody tr:nth-child(2) .delete-button').doesNotExist();
  });

  test('the QR image renders lazily, watermarked for free plans', async function (assert) {
    const links = [makeLink()];

    await render(
      <template><LinksTable @links={{links}} @watermark={{true}} /></template>
    );

    assert.dom('img').doesNotExist('QR not generated until opened');

    const summaries = document.querySelectorAll('summary');
    const qrSummary = [...summaries].find((el) =>
      el.textContent?.includes('View')
    );

    if (!qrSummary) throw new Error('QR summary not found');

    await click(qrSummary);

    assert.dom('img').exists();
    assert
      .dom('img')
      .hasAttribute('alt', 'QR code for https://nvp.local/abc123');

    const src = document.querySelector('img')?.getAttribute('src') ?? '';

    assert.ok(src.startsWith('data:image/svg+xml'), 'QR is an svg data uri');
    assert.ok(src.includes('nvp.gg'), 'free-plan QR carries the watermark');
  });

  test('a paid plan QR has no watermark', async function (assert) {
    const links = [makeLink()];

    await render(
      <template><LinksTable @links={{links}} @watermark={{false}} /></template>
    );

    const summaries = document.querySelectorAll('summary');
    const qrSummary = [...summaries].find((el) =>
      el.textContent?.includes('View')
    );

    if (!qrSummary) throw new Error('QR summary not found');

    await click(qrSummary);

    const src = document.querySelector('img')?.getAttribute('src') ?? '';

    assert.ok(src.startsWith('data:image/svg+xml'), 'QR is an svg data uri');
    assert.notOk(src.includes('nvp.gg'), 'no watermark for paid plans');
  });
});
