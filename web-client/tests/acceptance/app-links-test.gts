import { click, fillIn, findAll, visit } from '@ember/test-helpers';
import { module, test } from 'qunit';
import { setupApplicationTest } from 'ember-qunit';

import { setupApi } from '#test-helpers/api';
import { makeBilling, makeDomain } from '#test-helpers/fixtures';

import type { CustomDomain, DomainApps } from '#app/data/types';

const ACCOUNT = 'aaaaaaaa-0000-4000-8000-000000000001';
const FINGERPRINT = Array(32).fill('AB').join(':');
const FORM = '[data-test-app-links="links.example.com"]';

module('Acceptance | app links', function (hooks) {
  setupApplicationTest(hooks);

  const respond = setupApi(hooks);

  function resource(domain: CustomDomain) {
    const { id, ...attributes } = domain;

    return {
      type: 'custom-domain',
      id,
      attributes,
      relationships: {
        account: {
          data: { type: 'account', id: ACCOUNT },
          links: { related: `/api/v1/domains/${id}/account` },
        },
      },
    };
  }

  const included = [
    {
      type: 'account',
      id: ACCOUNT,
      attributes: { name: 'someone' },
      relationships: {
        admin: {
          data: { type: 'user', id: 'u' },
          links: { related: `/api/v1/accounts/${ACCOUNT}/admin` },
        },
      },
    },
    {
      type: 'user',
      id: 'u',
      attributes: { name: 'someone' },
      relationships: {
        account: {
          data: { type: 'account', id: ACCOUNT },
          links: { related: '/api/v1/users/u/account' },
        },
      },
    },
  ];

  function setupPage(options: {
    domain: CustomDomain;
    appLinks: boolean;
    onSave?: (apps: DomainApps) => void;
  }) {
    let { domain } = options;
    const memberships = [
      { accountId: ACCOUNT, accountName: 'someone', isPersonal: true, role: 'admin' },
    ];
    const { id: billingId, ...billing } = makeBilling({ appLinks: options.appLinks });

    respond('GET /_/auth/me', () => ({
      body: {
        authenticated: true,
        user: {
          id: 'u',
          name: 'someone',
          personalAccountId: ACCOUNT,
          logins: ['github'],
          memberships,
        },
      },
    }));
    respond('GET /api/v1/billing/status', () => ({
      body: { data: { type: 'billing-status', id: billingId, attributes: billing } },
    }));
    respond('GET /api/v1/domains', () => ({ body: { data: [resource(domain)], included } }));
    respond('PATCH /api/v1/domains/7', (sent) => {
      const { attributes } = (sent as { data: { attributes: DomainApps } }).data;

      options.onSave?.(attributes);

      domain = { ...domain, ...attributes };

      return { body: { data: resource(domain), included } };
    });
  }

  test('saves the apps of a domain', async function (assert) {
    const saved: DomainApps[] = [];

    setupPage({
      domain: makeDomain({ isVerified: true }),
      appLinks: true,
      onSave: (apps) => saved.push(apps),
    });

    await visit('/aaaaaaaa/domains');
    await click(`${FORM} summary`);

    assert.dom(`${FORM} summary`).includesText('(off)');

    await fillIn(`${FORM} [name="iosAppIds"]`, 'ABCDE12345.com.example.app\nABCDE12345.com.example.b\n');
    await fillIn(`${FORM} [name="packageName-0"]`, 'com.example.app');
    await fillIn(`${FORM} [name="fingerprints-0"]`, FINGERPRINT);
    // A row that stays empty is not sent
    await click(findAll(`${FORM} .actions button`)[1] as Element);

    assert.dom(`${FORM} fieldset`).exists({ count: 2 });

    await click(`${FORM} button[type="submit"]`);

    assert.deepEqual(saved, [
      {
        iosAppIds: ['ABCDE12345.com.example.app', 'ABCDE12345.com.example.b'],
        androidApps: [{ packageName: 'com.example.app', fingerprints: [FINGERPRINT] }],
      },
    ]);
    assert.dom(`${FORM} [role="status"]`).includesText('Saved');
    assert.dom(`${FORM} [name^="fingerprints"]`).exists({ count: 1 }).hasValue(FINGERPRINT);
    assert.dom(`${FORM} summary`).includesText('(on)');
  });

  test('shows the saved apps, and can remove one', async function (assert) {
    const saved: DomainApps[] = [];
    const app = (packageName: string) => ({ packageName, fingerprints: [FINGERPRINT] });

    setupPage({
      domain: makeDomain({
        isVerified: true,
        iosAppIds: ['ABCDE12345.com.example.app'],
        androidApps: [app('com.example.one'), app('com.example.two')],
      }),
      appLinks: true,
      onSave: (apps) => saved.push(apps),
    });

    await visit('/aaaaaaaa/domains');
    await click(`${FORM} summary`);

    assert.dom(`${FORM} [name="iosAppIds"]`).hasValue('ABCDE12345.com.example.app');
    assert.dom(`${FORM} [name="packageName-1"]`).hasValue('com.example.two');
    assert.dom(`${FORM} [name="fingerprints-1"]`).hasValue(FINGERPRINT);

    await click(`${FORM} fieldset button`);
    await fillIn(`${FORM} [name="iosAppIds"]`, '');
    await click(`${FORM} button[type="submit"]`);

    assert.deepEqual(saved, [{ iosAppIds: [], androidApps: [app('com.example.two')] }]);
  });

  test('shows why the apps were not saved', async function (assert) {
    setupPage({ domain: makeDomain({ isVerified: true }), appLinks: true });
    respond('PATCH /api/v1/domains/7', () => ({
      status: 422,
      body: { errors: [{ status: '422', detail: '"nope" is not a valid iOS app ID' }] },
    }));

    await visit('/aaaaaaaa/domains');
    await click(`${FORM} summary`);
    await fillIn(`${FORM} [name="iosAppIds"]`, 'nope');
    await click(`${FORM} button[type="submit"]`);

    assert.dom(`${FORM} [role="alert"]`).includesText('is not a valid iOS app ID');
    assert.dom(`${FORM} [name="iosAppIds"]`).hasValue('nope');
  });

  test('a plan without app links can only remove them', async function (assert) {
    const saved: DomainApps[] = [];

    setupPage({
      domain: makeDomain({ isVerified: true, iosAppIds: ['ABCDE12345.com.example.app'] }),
      appLinks: false,
      onSave: (apps) => saved.push(apps),
    });

    await visit('/aaaaaaaa/domains');
    await click(`${FORM} summary`);

    assert.dom(`${FORM} form`).doesNotExist();
    assert.dom(`${FORM} a[href="/pricing"]`).exists();

    await click(`${FORM} button`);

    assert.deepEqual(saved, [{ iosAppIds: [], androidApps: [] }]);
    assert.dom(`${FORM} button`).doesNotExist();
  });

  test('an unverified domain has no app form', async function (assert) {
    setupPage({ domain: makeDomain(), appLinks: true });

    await visit('/aaaaaaaa/domains');

    assert.dom('.domain-setup').exists();
    assert.dom(FORM).doesNotExist();
  });

  test('an api that does not send the apps yet leaves the page working', async function (assert) {
    setupPage({
      domain: makeDomain({ isVerified: true, iosAppIds: undefined, androidApps: undefined }),
      appLinks: true,
    });

    await visit('/aaaaaaaa/domains');

    assert.dom('.domain-table').includesText('links.example.com');
    assert.dom(FORM).doesNotExist();
    assert.dom('.add-form').exists();
  });
});
