import { click, fillIn, visit } from '@ember/test-helpers';
import { module, test } from 'qunit';
import { setupApplicationTest } from 'ember-qunit';

import { setupTabster } from 'ember-primitives/tabster';

import { setupApi } from '#test-helpers/api';
import { makeBilling, makeLink } from '#test-helpers/fixtures';

const ACCOUNT = 'aaaaaaaa-1111-2222-3333-444444444444';
const USER = 'cccccccc-1111-2222-3333-444444444444';

function belongsTo(type: string, id: string, related: string) {
  return { data: { type, id }, links: { related } };
}

const INCLUDED = [
  {
    type: 'account',
    id: ACCOUNT,
    attributes: { name: 'someone', isInternal: false },
    relationships: { admin: belongsTo('user', USER, `/api/v1/accounts/${ACCOUNT}/admin`) },
  },
  {
    type: 'user',
    id: USER,
    attributes: { name: 'someone' },
    relationships: { account: belongsTo('account', ACCOUNT, `/api/v1/users/${USER}/account`) },
  },
];

module('Acceptance | create a link with a preview', function (hooks) {
  setupApplicationTest(hooks);

  hooks.beforeEach(function () {
    return setupTabster(this);
  });

  const respond = setupApi(hooks);

  function setup(socialPreviews: boolean, onCreate: (attributes: unknown) => void) {
    respond('GET /_/auth/me', () => ({
      body: {
        authenticated: true,
        user: {
          id: USER,
          name: 'someone',
          isStaff: false,
          personalAccountId: ACCOUNT,
          memberships: [
            { accountId: ACCOUNT, accountName: 'someone', isPersonal: true, role: 'admin' },
          ],
        },
      },
    }));
    respond('GET /api/v1/billing/status', () => {
      const { id, ...attributes } = makeBilling({ socialPreviews });

      return { body: { data: { type: 'billing-status', id, attributes } } };
    });
    respond('GET /api/v1/domains', () => ({ body: { data: [] } }));
    respond('GET /api/v1/links', () => ({ body: { data: [] } }));
    respond('POST /api/v1/links', (sent) => {
      onCreate((sent as { data: { attributes: unknown } }).data.attributes);

      const { id, ...attributes } = makeLink();
      const relationships = {
        ownedBy: belongsTo('account', ACCOUNT, `/api/v1/links/${id}/ownedBy`),
        createdBy: belongsTo('user', USER, `/api/v1/links/${id}/createdBy`),
      };

      return {
        status: 201,
        body: { data: { type: 'link', id, attributes, relationships }, included: INCLUDED },
      };
    });
  }

  test('with a social preview', async function (assert) {
    setup(true, (attributes) => {
      assert.step('create');
      assert.deepEqual(attributes, {
        original: 'https://example.com/sale',
        domain: null,
        path: null,
        iosUrl: null,
        androidUrl: null,
        previewTitle: 'Spring sale',
        previewDescription: null,
        previewImageUrl: null,
      });
    });

    await visit('/aaaaaaaa/links');
    await fillIn('[name="url"]', 'https://example.com/sale');
    await fillIn('[name="previewTitle"]', 'Spring sale');
    assert.dom('[data-test-preview-card]').hasText('Spring sale');

    await click('.create-form button[type="submit"]');

    assert.verifySteps(['create']);
    assert.dom('[name="previewTitle"]').hasValue('');
    assert.dom('[data-test-preview-card]').doesNotExist();
  });

  test('a plan without social previews has no preview fields', async function (assert) {
    setup(false, (attributes) => {
      assert.step('create');
      assert.deepEqual(attributes, { original: 'https://example.com/sale', domain: null, path: null, iosUrl: null, androidUrl: null });
    });

    await visit('/aaaaaaaa/links');
    assert.dom('[name="previewTitle"]').doesNotExist();

    await fillIn('[name="url"]', 'https://example.com/sale');
    await click('.create-form button[type="submit"]');

    assert.verifySteps(['create']);
  });
});
