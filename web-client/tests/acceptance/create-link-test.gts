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

const included = [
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

module('Acceptance | create a link', function (hooks) {
  setupApplicationTest(hooks);

  hooks.beforeEach(function () {
    return setupTabster(this);
  });

  const respond = setupApi(hooks);

  function respondWithPlan(deviceDestinations: boolean) {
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
      const { id, ...attributes } = makeBilling({ deviceDestinations });

      return { body: { data: { type: 'billing-status', id, attributes } } };
    });
    respond('GET /api/v1/domains', () => ({ body: { data: [] } }));
    respond('GET /api/v1/links', () => ({ body: { data: [] } }));
  }

  test('with device destinations', async function (assert) {
    respondWithPlan(true);
    respond('POST /api/v1/links', (sent) => {
      const sentAttributes = (sent as { data: { attributes: Record<string, unknown> } }).data
        .attributes;

      assert.deepEqual(sentAttributes, {
        original: 'https://example.com/',
        domain: null,
        path: null,
        iosUrl: 'https://apps.apple.com/app/id1',
        androidUrl: null,
      });
      assert.step('create');

      const { id, ...attributes } = makeLink(sentAttributes);

      return {
        status: 201,
        body: {
          data: {
            type: 'link',
            id,
            attributes,
            relationships: {
              ownedBy: belongsTo('account', ACCOUNT, `/api/v1/links/${id}/ownedBy`),
              createdBy: belongsTo('user', USER, `/api/v1/links/${id}/createdBy`),
            },
          },
          included,
        },
      };
    });

    await visit('/aaaaaaaa/links');
    await fillIn('input[name="url"]', 'https://example.com/');
    await fillIn('input[name="iosUrl"]', 'https://apps.apple.com/app/id1');
    await click('.create-form button[type="submit"]');

    assert.verifySteps(['create']);
    assert.dom('input[name="iosUrl"]').hasValue('');
  });

  test('a plan without device destinations has no inputs for them', async function (assert) {
    respondWithPlan(false);

    await visit('/aaaaaaaa/links');

    assert.dom('input[name="url"]').exists();
    assert.dom('input[name="iosUrl"]').doesNotExist();
    assert.dom('input[name="androidUrl"]').doesNotExist();
  });
});
