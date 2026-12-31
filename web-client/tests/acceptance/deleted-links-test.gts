import { click, visit } from '@ember/test-helpers';
import { module, test } from 'qunit';
import { setupApplicationTest } from 'ember-qunit';

import { setupTabster } from 'ember-primitives/tabster';

import { setupApi } from '#test-helpers/api';
import { makeBilling, makeLink } from '#test-helpers/fixtures';

const ACCOUNT = 'aaaaaaaa-1111-2222-3333-444444444444';
const USER = 'cccccccc-1111-2222-3333-444444444444';

const ACCOUNT_RESOURCE = {
  type: 'account',
  id: ACCOUNT,
  attributes: { name: 'someone', isInternal: false },
  relationships: { admin: belongsTo('user', USER, `/api/v1/accounts/${ACCOUNT}/admin`) },
};
const USER_RESOURCE = {
  type: 'user',
  id: USER,
  attributes: { name: 'someone' },
  relationships: { account: belongsTo('account', ACCOUNT, `/api/v1/users/${USER}/account`) },
};

function belongsTo(type: string, id: string, related: string) {
  return { data: { type, id }, links: { related } };
}

module('Acceptance | deleted links', function (hooks) {
  setupApplicationTest(hooks);

  hooks.beforeEach(function () {
    return setupTabster(this);
  });

  const respond = setupApi(hooks);

  test('a deleted link can be restored, and deleted again', async function (assert) {
    let deletedAt: string | null = null;

    const link = () => {
      const { id, ...attributes } = makeLink({ deletedAt });

      return {
        type: 'link',
        id,
        attributes,
        relationships: {
          ownedBy: belongsTo('account', ACCOUNT, `/api/v1/links/${id}/ownedBy`),
          createdBy: belongsTo('user', USER, `/api/v1/links/${id}/createdBy`),
        },
      };
    };
    const included = [ACCOUNT_RESOURCE, USER_RESOURCE];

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
      const { id, ...attributes } = makeBilling();

      return { body: { data: { type: 'billing-status', id, attributes } } };
    });
    respond('GET /api/v1/domains', () => ({ body: { data: [] } }));
    respond('GET /api/v1/links', (_sent, query) => {
      const isListed = query.has('filter[deleted]') === Boolean(deletedAt);

      return { body: isListed ? { data: [link()], included } : { data: [] } };
    });
    respond('DELETE /api/v1/links/link-1', () => {
      assert.step('delete');
      deletedAt = '2026-08-10T12:00:00.000Z';

      return { body: { data: null } };
    });
    respond('POST /api/v1/links/link-1/restore', () => {
      assert.step('restore');
      deletedAt = null;

      return { body: { data: link(), included } };
    });

    const deleteIt = async () => {
      await click('.delete-button');
      await click('[data-confirm]');
    };

    await visit('/aaaaaaaa/links');
    assert.dom('table').containsText('https://nvp.local/abc123');

    await deleteIt();
    assert.dom('table').doesNotContainText('https://nvp.local/abc123');

    await click('a[href="/aaaaaaaa/deleted-links"]');
    assert.dom('table').containsText('https://nvp.local/abc123');

    await click('.restore-button');
    assert.dom('.nvp__table__empty').hasText('No deleted links.');

    await click('a[href="/aaaaaaaa/links"]');
    assert.dom('table').containsText('https://nvp.local/abc123');

    await deleteIt();
    assert.dom('table').doesNotContainText('https://nvp.local/abc123');

    assert.verifySteps(['delete', 'restore', 'delete']);
  });
});
