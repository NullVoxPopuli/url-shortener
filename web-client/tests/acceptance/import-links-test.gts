import { click, select, triggerEvent, visit, waitFor, waitUntil } from '@ember/test-helpers';
import { module, test } from 'qunit';
import { setupApplicationTest } from 'ember-qunit';

import { setupTabster } from 'ember-primitives/tabster';

import { setupApi } from '#test-helpers/api';
import { makeBilling, makeDomain, makeLink } from '#test-helpers/fixtures';

const ACCOUNT = 'aaaaaaaa-1111-2222-3333-444444444444';
const USER = 'cccccccc-1111-2222-3333-444444444444';
const DOMAIN = 'go.example.com';

interface Sent {
  domain: string | null;
  links: Array<{ original: string; path?: string }>;
}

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

function linkResource() {
  const { id, ...attributes } = makeLink({ shortUrl: `https://${DOMAIN}/spring` });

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

async function choose(csv: string) {
  await triggerEvent('input[type="file"]', 'change', {
    files: [new File([csv], 'links.csv', { type: 'text/csv' })],
  });
  await waitFor('select[name="domain"], [role="alert"]');
}

async function runImport(button: string) {
  await click(button);
  await waitUntil(() => document.querySelector('h2')?.textContent === 'Results');
}

function created({ domain, links }: Sent) {
  return {
    body: {
      meta: {
        results: links.map(({ path }, index) => ({
          status: 'created',
          shortUrl: `https://${domain ?? 'nvp.local'}/${path ?? `code${index}`}`,
        })),
      },
    },
  };
}

module('Acceptance | import links', function (hooks) {
  setupApplicationTest(hooks);

  hooks.beforeEach(function () {
    return setupTabster(this);
  });

  const respond = setupApi(hooks);

  let remaining: number;
  let isVerified: boolean;
  let links: unknown[];

  hooks.beforeEach(function () {
    remaining = 100;
    isVerified = true;
    links = [];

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
      const { id, ...attributes } = makeBilling({ planKey: 'essentials', remaining });

      return { body: { data: { type: 'billing-status', id, attributes } } };
    });
    respond('GET /api/v1/links', () => ({ body: { data: links, included: links.length ? INCLUDED : [] } }));
    respond('GET /api/v1/domains', () => {
      const { id, ...attributes } = makeDomain({ hostname: DOMAIN, isVerified });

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
  });

  test('imports a Firebase export to a custom domain', async function (assert) {
    respond('POST /api/v1/links/import', (body, query) => {
      const sent = body as Sent;

      assert.strictEqual(query.get('accountId'), ACCOUNT);
      assert.deepEqual(sent, {
        domain: DOMAIN,
        links: [
          { original: 'https://example.com/spring?utm_source=mail', path: 'spring' },
          { original: 'https://example.com/taken', path: 'taken' },
        ],
      });
      links = [linkResource()];

      return {
        body: {
          meta: {
            results: [
              { status: 'created', shortUrl: `https://${DOMAIN}/spring` },
              { status: 'error', error: { detail: 'go.example.com/taken is already used' } },
            ],
          },
        },
      };
    });

    await visit('/aaaaaaaa/links');
    assert.dom('table').doesNotContainText('spring');
    await click('a[href="/aaaaaaaa/import-links"]');

    await choose(
      [
        'Short link,Deep link,UTM source',
        'https://go.example.com/spring,https://example.com/spring,mail',
        'https://go.example.com/taken,https://example.com/taken,',
        'https://go.example.com/bad,not a url,',
        '',
      ].join('\r\n')
    );

    assert.dom('[data-test-no-paths]').exists('the default domain keeps no paths');
    assert.dom('[data-test-duplicates]').exists();
    assert.dom('tbody').containsText('Generated code');

    await select('select[name="domain"]', DOMAIN);

    assert.dom('[data-test-no-paths]').doesNotExist();
    assert.dom('[data-test-duplicates]').doesNotExist();
    assert.dom('[data-test-other-hosts]').doesNotExist();
    assert.dom('[data-test-quota]').doesNotExist();
    assert.dom('[data-test-counts]').hasText('3 rows, 1 with problems');
    assert.dom('.problems').containsText('Row 4: The destination is not a web address');
    assert.dom('tbody').containsText(`https://${DOMAIN}/spring`);
    assert.dom('tbody').containsText('https://example.com/spring?utm_source=mail');

    await runImport('.start-import');

    assert.dom('.counts').containsText('1 created');
    assert.dom('.counts').containsText('1 failed');
    assert.dom('.counts').containsText('1 skipped');
    assert.dom('.problems').hasText('Row 3: go.example.com/taken is already used');

    await click('.actions a');
    assert.dom('table').containsText(`https://${DOMAIN}/spring`, 'the list is loaded again');
  });

  test('sends a large file in batches, and continues after a failure', async function (assert) {
    let isFailing = true;

    respond('POST /api/v1/links/import', (body) => {
      const sent = body as Sent;

      assert.step(`${sent.links[0]?.original} +${sent.links.length}`);

      if (isFailing && sent.links.length < 500) {
        isFailing = false;

        return { status: 422, body: { errors: [{ detail: 'Not now' }] } };
      }

      return created(sent);
    });

    remaining = 600;
    await visit('/aaaaaaaa/import-links');
    await choose(
      ['url', ...Array.from({ length: 620 }, (_, i) => `https://example.com/${i}`)].join('\n')
    );

    assert.dom('[data-test-quota]').containsText('620');
    assert.dom('[data-test-quota]').containsText('600');
    assert.dom('tbody tr').exists({ count: 10 });

    await runImport('.start-import');

    assert.dom('[role="status"]').hasText('500 of 620 rows done');
    assert.dom('[role="alert"]').hasText('The import stopped. Not now');

    await runImport('.actions button');

    assert.dom('[role="status"]').hasText('620 of 620 rows done');
    assert.dom('[role="alert"]').doesNotExist();
    assert.dom('.counts').containsText('620 created');
    assert.verifySteps([
      'https://example.com/0 +500',
      'https://example.com/500 +120',
      'https://example.com/500 +120',
    ]);
  });

  test('a domain that is not set up has a warning, and can be used', async function (assert) {
    isVerified = false;

    await visit('/aaaaaaaa/import-links');
    await choose('path,url\na b,https://example.com/\nc,https://example.com/');
    assert.dom('.start-import').exists();

    await select('select[name="domain"]', DOMAIN);
    assert.dom('.problems').containsText('Row 2: The path "a b"');
    assert.dom('[data-test-not-ready]').containsText('will not work until');
    assert.dom('.start-import').exists();
  });

  test('columns can be chosen, and an unreadable file is refused', async function (assert) {
    respond('POST /api/v1/links/import', (body) => {
      assert.deepEqual(body, {
        domain: DOMAIN,
        links: [{ original: 'https://example.com/', path: 'b' }],
      });

      return created(body as Sent);
    });

    await visit('/aaaaaaaa/import-links');
    await choose('a,"b');
    assert.dom('[role="alert"]').containsText('Row 1 has a quote that does not close');

    await choose('https://old.page.link/a/b,https://example.com/\n');
    assert.dom('input[name="hasHeader"]').isNotChecked();
    assert.dom('.start-import').doesNotExist();

    await select('select[name="domain"]', DOMAIN);
    await select('select[name="original"]', '1');
    await select('select[name="path"]', '0');

    assert.dom('[data-test-shortened]').exists();
    assert.dom('[data-test-other-hosts]').exists();

    await runImport('.start-import');
    assert.dom('.counts').containsText('1 created');
  });
});
