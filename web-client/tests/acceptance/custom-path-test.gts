import { click, fillIn, select, visit } from '@ember/test-helpers';
import { module, test } from 'qunit';
import { setupApplicationTest } from 'ember-qunit';

import { setupTabster } from 'ember-primitives/tabster';

import { setupApi } from '#test-helpers/api';
import { makeBilling, makeDomain, makeLink } from '#test-helpers/fixtures';

const ACCOUNT = 'aaaaaaaa-1111-2222-3333-444444444444';
const USER = 'cccccccc-1111-2222-3333-444444444444';
const TAKEN = 'go.example.com/taken is already used by another link';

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

function linkResource(path: string) {
  const { id, ...attributes } = makeLink({
    domain: 'go.example.com',
    path,
    shortUrl: `https://go.example.com/${path}`,
  });

  return {
    type: 'link',
    id,
    attributes,
    relationships: {
      ownedBy: belongsTo('account', ACCOUNT, `/api/v1/links/${id}/ownedBy`),
      createdBy: belongsTo('user', USER, `/api/v1/links/${id}/createdBy`),
    },
  };
}

function pathOf(sent: unknown) {
  return (sent as { data: { attributes: { path: string } } }).data.attributes.path;
}

module('Acceptance | custom path', function (hooks) {
  setupApplicationTest(hooks);

  hooks.beforeEach(function () {
    return setupTabster(this);
  });

  const respond = setupApi(hooks);

  test('a path can be set on create and changed, with errors on the field', async function (assert) {
    let saved: string | null = null;

    const save = (sent: unknown) => {
      const path = pathOf(sent);

      assert.step(path);

      if (path === 'taken') {
        return {
          status: 409,
          body: {
            errors: [
              { status: '409', detail: TAKEN, source: { pointer: '/data/attributes/path' } },
            ],
          },
        };
      }

      saved = path;

      return { body: { data: linkResource(path), included: INCLUDED } };
    };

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
      const { id, ...attributes } = makeBilling({ planKey: 'pro', linkEditsPerMonth: 50 });

      return { body: { data: { type: 'billing-status', id, attributes } } };
    });
    respond('GET /api/v1/domains', () => {
      const { id, ...attributes } = makeDomain({ hostname: 'go.example.com' });

      return {
        body: {
          data: [
            {
              type: 'custom-domain',
              id,
              attributes,
              relationships: { account: belongsTo('account', ACCOUNT, `/api/v1/domains/${id}/account`) },
            },
          ],
          included: INCLUDED,
        },
      };
    });
    respond('GET /api/v1/links', () => ({
      body: saved ? { data: [linkResource(saved)], included: INCLUDED } : { data: [] },
    }));
    respond('POST /api/v1/links', save);
    respond('PATCH /api/v1/links/link-1', save);

    await visit('/aaaaaaaa/links');
    assert.dom('input[name="path"]').doesNotExist('the default domain has no custom paths');

    await fillIn('.create-form input[name="url"]', 'https://example.com/');
    await select('select[name="domain"]', 'go.example.com');
    assert.dom('[data-test-domain-warning]').containsText('go.example.com is not set up yet');
    await fillIn('.create-form input[name="path"]', 'taken');
    assert.dom('.create-form .preview').containsText('https://go.example.com/taken');

    await click('.create-form button[type="submit"]');
    assert.dom('.create-form [role="alert"]').hasText(TAKEN);

    await fillIn('.create-form input[name="path"]', 'spring');
    await click('.create-form button[type="submit"]');
    assert.dom('table').containsText('https://go.example.com/spring');
    assert.dom('input[name="path"]').doesNotExist('the form is reset');

    await click('.edit-button');
    await fillIn('.editor input[name="path"]', 'taken');
    await click('.editor button[type="submit"]');
    assert.dom('.editor [role="alert"]').hasText(TAKEN);

    await fillIn('.editor input[name="path"]', 'summer');
    await click('.editor button[type="submit"]');
    assert.dom('.editor').doesNotExist();
    assert.dom('table').containsText('https://go.example.com/summer');

    assert.verifySteps(['taken', 'spring', 'taken', 'summer']);
  });
});
