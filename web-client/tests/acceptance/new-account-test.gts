import { click, currentURL, fillIn, visit } from '@ember/test-helpers';
import { module, test } from 'qunit';
import { setupApplicationTest } from 'ember-qunit';

import { setupApi } from '#test-helpers/api';
import { makeBilling } from '#test-helpers/fixtures';

const PERSONAL = 'aaaaaaaa-1111-2222-3333-444444444444';
const TEAM = 'bbbbbbbb-1111-2222-3333-444444444444';
const USER = 'cccccccc-1111-2222-3333-444444444444';

function membership(accountId: string, accountName: string) {
  return { accountId, accountName, isPersonal: accountId === PERSONAL, role: 'admin' };
}

function me(memberships: object[]) {
  return {
    body: {
      authenticated: true,
      user: { id: USER, name: 'someone', isStaff: false, personalAccountId: PERSONAL, memberships },
    },
  };
}

function belongsTo(type: string, id: string, related: string) {
  return { data: { type, id }, links: { related } };
}

function nameOf(sent: unknown) {
  return (sent as { data: { attributes: { name: string } } }).data.attributes.name;
}

module('Acceptance | new account', function (hooks) {
  setupApplicationTest(hooks);

  const respond = setupApi(hooks);

  test('creates an account and opens it', async function (assert) {
    const memberships = [membership(PERSONAL, 'someone')];

    respond('GET /_/auth/me', () => me(memberships));
    respond('POST /api/v1/accounts', (sent) => {
      assert.step(nameOf(sent));
      memberships.push(membership(TEAM, 'Side Project'));

      return {
        status: 201,
        body: {
          data: {
            type: 'account',
            id: TEAM,
            attributes: { name: 'Side Project', isInternal: false },
            relationships: { admin: belongsTo('user', USER, `/api/v1/accounts/${TEAM}/admin`) },
          },
          included: [
            {
              type: 'user',
              id: USER,
              attributes: { name: 'someone' },
              relationships: { account: belongsTo('account', PERSONAL, `/api/v1/users/${USER}/account`) },
            },
          ],
        },
      };
    });

    respond('GET /api/v1/links', () => ({ body: { data: [] } }));
    respond('GET /api/v1/billing/status', () => {
      const { id, ...attributes } = makeBilling();

      return { body: { data: { type: 'billing-status', id, attributes } } };
    });

    await visit('/aaaaaaaa/new-account');
    await fillIn('[name="name"]', 'Side Project');
    await click('.new-account-form button');

    assert.verifySteps(['Side Project']);
    assert.strictEqual(currentURL(), '/bbbbbbbb');
    assert.dom('.account-switcher button').hasText('Side Project');
  });

  test('shows why the plan does not allow it', async function (assert) {
    const detail = 'Your plan does not include additional accounts. Upgrade to create one.';

    respond('GET /_/auth/me', () => me([membership(PERSONAL, 'someone')]));
    respond('POST /api/v1/accounts', () => ({
      status: 402,
      body: { errors: [{ status: '402', title: 'Additional account limit reached', detail }] },
    }));

    await visit('/aaaaaaaa/new-account');
    await fillIn('[name="name"]', 'Side Project');
    await click('.new-account-form button');

    assert.dom('[role="alert"]').hasText(detail);
    assert.strictEqual(currentURL(), '/aaaaaaaa/new-account');
  });
});
