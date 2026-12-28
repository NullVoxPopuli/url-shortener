import { click, fillIn, render } from '@ember/test-helpers';
import { module, test } from 'qunit';
import { setupRenderingTest } from 'ember-qunit';

import { cacheKeyFor } from '@warp-drive/core';
import { serializePatch } from '@warp-drive/utilities/json-api';

import { EditLinkForm } from '#app/routes/dashboard/edit-link-form.gts';
import { LinksTable } from '#app/routes/dashboard/links-table.gts';
import { makeLink } from '#test-helpers/fixtures';
import { pushLink } from '#test-helpers/store';

import type { Store } from '@warp-drive/core';
import type { Link } from '#app/data/types';
import type { LinkEditing } from '#app/routes/dashboard/links-table.gts';

/**
 * The attributes the PATCH body would carry for the editable copy.
 */
function changedOn(owner: object, editable: Link) {
  const store = (owner as { lookup(name: string): unknown }).lookup('service:store') as Store;
  const { attributes } = serializePatch(store.cache, cacheKeyFor(editable)).data;

  return Object.entries(attributes ?? {})
    .map(([name, value]) => `${name}=${JSON.stringify(value)}`)
    .join('&');
}

function editing(overrides?: Partial<LinkEditing>): LinkEditing {
  return {
    id: null,
    remaining: null,
    canSetExpiration: true,
    canSetDeviceDestinations: true,
    canSetPreview: true,
    start: () => {},
    cancel: () => {},
    save: () => {},
    ...overrides,
  };
}

module('Rendering | dashboard | EditLinkForm', function (hooks) {
  setupRenderingTest(hooks);

  test('saves only what changed', async function (assert) {
    const link = pushLink(this.owner, { original: 'https://example.com/old', expiresAt: null });
    const onSave = (editable: Link) => assert.step(changedOn(this.owner, editable));
    const onCancel = () => assert.step('cancel');

    await render(
      <template>
        <EditLinkForm
          @link={{link}}
          @canSetExpiration={{true}}
          @canSetDeviceDestinations={{true}}
          @canSetPreview={{true}}
          @isSaving={{false}}
          @onSave={{onSave}}
          @onCancel={{onCancel}}
        />
      </template>
    );

    assert.dom('input[name="original"]').hasValue('https://example.com/old');
    assert.dom('input[name="expiresAt"]').hasValue('');

    await fillIn('input[name="original"]', 'https://example.com/new');
    await click('button[type="submit"]');

    assert.verifySteps(['original="https://example.com/new"']);
  });

  test('an expiration date means the end of that day, UTC', async function (assert) {
    const link = pushLink(this.owner, { expiresAt: '2026-10-01T23:59:59.000Z' });
    const onSave = (editable: Link) => assert.step(changedOn(this.owner, editable));
    const onCancel = () => assert.step('cancel');

    await render(
      <template>
        <EditLinkForm
          @link={{link}}
          @canSetExpiration={{true}}
          @canSetDeviceDestinations={{true}}
          @canSetPreview={{true}}
          @isSaving={{false}}
          @onSave={{onSave}}
          @onCancel={{onCancel}}
        />
      </template>
    );

    assert.dom('input[name="expiresAt"]').hasValue('2026-10-01');

    await fillIn('input[name="expiresAt"]', '2026-12-31');
    await click('button[type="submit"]');

    assert.verifySteps(['expiresAt="2026-12-31T23:59:59.000Z"']);
  });

  test('the Clear button empties the date and sends null', async function (assert) {
    const link = pushLink(this.owner, { expiresAt: '2026-10-01T23:59:59.000Z' });
    const onSave = (editable: Link) => assert.step(changedOn(this.owner, editable));
    const onCancel = () => assert.step('cancel');

    await render(
      <template>
        <EditLinkForm
          @link={{link}}
          @canSetExpiration={{true}}
          @canSetDeviceDestinations={{true}}
          @canSetPreview={{true}}
          @isSaving={{false}}
          @onSave={{onSave}}
          @onCancel={{onCancel}}
        />
      </template>
    );

    assert.dom('[data-test-clear-expires]').exists();

    await click('[data-test-clear-expires]');

    assert.dom('input[name="expiresAt"]').hasValue('');

    await click('button[type="submit"]');

    assert.verifySteps(['expiresAt=null']);
  });

  test('device destinations can be set and cleared', async function (assert) {
    const link = pushLink(this.owner, { iosUrl: 'https://example.com/ios' });
    const onSave = (editable: Link) => assert.step(changedOn(this.owner, editable));
    const onCancel = () => assert.step('cancel');

    await render(
      <template>
        <EditLinkForm
          @link={{link}}
          @canSetExpiration={{true}}
          @canSetDeviceDestinations={{true}}
          @canSetPreview={{false}}
          @isSaving={{false}}
          @onSave={{onSave}}
          @onCancel={{onCancel}}
        />
      </template>
    );

    assert.dom('input[name="iosUrl"]').hasValue('https://example.com/ios');
    assert.dom('input[name="androidUrl"]').hasValue('');
    assert.dom('fieldset').containsText('Most iPads identify as a Mac');

    await fillIn('input[name="iosUrl"]', '');
    await fillIn('input[name="androidUrl"]', 'https://example.com/android');
    await click('button[type="submit"]');

    assert.verifySteps(['iosUrl=null&androidUrl="https://example.com/android"']);
  });

  test('no inputs for features that the plan does not have', async function (assert) {
    const link = pushLink(this.owner);
    const onSave = (editable: Link) => assert.step(`save:${changedOn(this.owner, editable)}`);
    const onCancel = () => assert.step('cancel');

    await render(
      <template>
        <EditLinkForm
          @link={{link}}
          @canSetExpiration={{false}}
          @canSetDeviceDestinations={{false}}
          @canSetPreview={{false}}
          @isSaving={{false}}
          @onSave={{onSave}}
          @onCancel={{onCancel}}
        />
      </template>
    );

    assert.dom('input[name="expiresAt"]').doesNotExist();
    assert.dom('input[name="iosUrl"]').doesNotExist();
    assert.dom('input[name="androidUrl"]').doesNotExist();
    assert.dom('[name="previewTitle"]').doesNotExist();

    // nothing changed: the cache reports no changed fields
    await click('button[type="submit"]');

    assert.verifySteps(['save:']);
  });
});

module('Rendering | dashboard | EditLinkForm social preview', function (hooks) {
  setupRenderingTest(hooks);

  test('the fields fill in, preview, and save only what changed', async function (assert) {
    const link = pushLink(this.owner, { previewTitle: 'Old', previewDescription: 'Half off' });
    const onSave = (editable: Link) => assert.step(changedOn(this.owner, editable));
    const onCancel = () => assert.step('cancel');

    await render(
      <template>
        <EditLinkForm
          @link={{link}}
          @canSetExpiration={{true}}
          @canSetPreview={{true}}
          @canSetDeviceDestinations={{false}}
          @isSaving={{false}}
          @onSave={{onSave}}
          @onCancel={{onCancel}}
        />
      </template>
    );

    assert.dom('.social-preview').hasAttribute('open');
    assert.dom('[name="previewTitle"]').hasValue('Old');
    assert.dom('[name="previewDescription"]').hasValue('Half off');

    await fillIn('[name="previewTitle"]', 'New');
    await fillIn('[name="previewDescription"]', '');

    assert.dom('[data-test-preview-card]').hasText('New');

    await click('button[type="submit"]');

    assert.verifySteps(['previewTitle="New"&previewDescription=null']);
  });

  test('the section starts closed, and opens for an invalid image URL', async function (assert) {
    const link = pushLink(this.owner);
    const onSave = () => assert.step('save');
    const onCancel = () => assert.step('cancel');

    await render(
      <template>
        <EditLinkForm
          @link={{link}}
          @canSetExpiration={{true}}
          @canSetPreview={{true}}
          @canSetDeviceDestinations={{false}}
          @isSaving={{false}}
          @onSave={{onSave}}
          @onCancel={{onCancel}}
        />
      </template>
    );

    assert.dom('.social-preview').doesNotHaveAttribute('open');
    assert.dom('[data-test-preview-card]').doesNotExist();

    await fillIn('[name="previewImageUrl"]', 'http://example.com/a.png');
    assert.dom('.card img').doesNotExist();

    await click('button[type="submit"]');

    assert.dom('.social-preview').hasAttribute('open');
    assert.verifySteps([]);
  });
});

module('Rendering | dashboard | EditLinkForm custom path', function (hooks) {
  setupRenderingTest(hooks);

  test('previews, saves, and clears the path', async function (assert) {
    const link = pushLink(this.owner, { domain: 'go.example.com', path: 'spring' });
    const onSave = (editable: Link) => assert.step(changedOn(this.owner, editable));
    const onCancel = () => assert.step('cancel');

    await render(
      <template>
        <EditLinkForm
          @link={{link}}
          @canSetExpiration={{false}}
          @canSetDeviceDestinations={{false}}
          @canSetPreview={{false}}
          @isSaving={{false}}
          @pathError="go.example.com/spring is already used"
          @onSave={{onSave}}
          @onCancel={{onCancel}}
        />
      </template>
    );

    assert.dom('input[name="path"]').hasValue('spring');
    assert.dom('.preview').containsText('https://go.example.com/spring');
    assert.dom('input[name="path"]').hasAria('invalid', 'true');
    assert.dom('[role="alert"]').hasText('go.example.com/spring is already used');

    await fillIn('input[name="path"]', 'summer');
    assert.dom('.preview').containsText('https://go.example.com/summer');
    await click('button[type="submit"]');

    await fillIn('input[name="path"]', '');
    await click('button[type="submit"]');

    assert.verifySteps(['path="summer"', 'path=null']);
  });

  test('no path input on the default domain', async function (assert) {
    const link = pushLink(this.owner);
    const noop = () => {};

    await render(
      <template>
        <EditLinkForm
          @link={{link}}
          @canSetExpiration={{false}}
          @canSetDeviceDestinations={{false}}
          @canSetPreview={{false}}
          @isSaving={{false}}
          @onSave={{noop}}
          @onCancel={{noop}}
        />
      </template>
    );

    assert.dom('input[name="original"]').exists();
    assert.dom('input[name="path"]').doesNotExist();
  });
});

module('Rendering | dashboard | EditLinkForm record', function (hooks) {
  setupRenderingTest(hooks);

  test('typing touches neither the record nor the copy until submit', async function (assert) {
    const link = pushLink(this.owner, { original: 'https://example.com/old' });
    const onSave = () => assert.step('save');
    const onCancel = () => assert.step('cancel');

    await render(
      <template>
        <EditLinkForm
          @link={{link}}
          @canSetExpiration={{true}}
          @canSetDeviceDestinations={{true}}
          @canSetPreview={{true}}
          @isSaving={{false}}
          @onSave={{onSave}}
          @onCancel={{onCancel}}
        />
      </template>
    );

    await fillIn('input[name="original"]', 'https://example.com/new');

    assert.strictEqual(link.original, 'https://example.com/old');
    assert.verifySteps([]);
  });
});

module('Rendering | dashboard | LinksTable editing', function (hooks) {
  setupRenderingTest(hooks);

  test('@editing adds an Edit button that starts editing the link', async function (assert) {
    const links = [makeLink({ id: 'link-1' })];
    const options = editing({ start: (link: Link) => assert.step(`start:${link.id}`) });

    await render(
      <template>
        <LinksTable @links={{links}} @watermark={{true}} @editing={{options}} />
      </template>
    );

    assert.dom('th').exists({ count: 6 });
    assert.dom('.edit-button').doesNotHaveAttribute('aria-disabled');

    await click('.edit-button');

    assert.verifySteps(['start:link-1']);
    assert.dom('.editor').doesNotExist();
  });

  test('the editor opens above the table for the link whose id is being edited', async function (assert) {
    const links = [
      pushLink(this.owner, { id: 'link-1' }),
      pushLink(this.owner, { id: 'link-2' }),
    ];
    const options = editing({
      id: 'link-2',
      save: (link: Link, editable: Link) =>
        assert.step(`save:${link.id}:${changedOn(this.owner, editable)}`),
    });

    await render(
      <template>
        <LinksTable @links={{links}} @watermark={{true}} @editing={{options}} />
      </template>
    );

    assert.dom('.editor').exists({ count: 1 });
    assert.dom('.editor h3').containsText('Editing');
    assert.dom('.editor h3').containsText('https://nvp.local/abc123');
    assert.dom('tbody tr').exists({ count: 2 });

    await fillIn('.editor input[name="original"]', 'https://example.com/changed');
    await click('.editor button[type="submit"]');

    assert.verifySteps(['save:link-2:original="https://example.com/changed"']);
  });

  test('no edits left disables the Edit button', async function (assert) {
    const links = [makeLink()];
    const options = editing({ remaining: 0 });

    await render(
      <template>
        <LinksTable @links={{links}} @watermark={{true}} @editing={{options}} />
      </template>
    );

    // nvp.ui renders the boolean as an empty attribute
    assert.dom('.edit-button').hasAttribute('aria-disabled');
  });
});
