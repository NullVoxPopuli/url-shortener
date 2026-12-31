import { test } from '@japa/runner';
import { assert } from 'chai';
import { DateTime } from 'luxon';
import type { ApiClient } from '@japa/api-client';
import db from '@adonisjs/lucid/services/db';
import type User from '#models/user';
import AccountMembership from '#models/account_membership';
import CustomDomain from '#models/custom_domain';
import CustomLink from '#models/custom_link';
import Link from '#models/link';
import { API_DOMAIN, DOMAIN } from '#start/env';
import { linksThisMonth } from '#services/link_quota';
import { overridePlan } from '#services/plan_override';
import { NO_SUBSCRIPTION_PLAN } from '#services/plans';
import { createLink, createNewAccount } from '#tests/db';
import { setup } from '#tests/helpers';
import { assertUnauthorized } from '#tests/jsonapi';

const LIMIT = NO_SUBSCRIPTION_PLAN.monthlyLinkLimit;

const anonymous = (client: ApiClient, body: Record<string, unknown>) =>
  client.post(`http://${API_DOMAIN}/api/v1/links/import`).json(body).headers({
    Accept: 'application/vnd.api+json',
    'Content-Type': 'application/vnd.api+json',
  });

const send = (client: ApiClient, user: User, body: Record<string, unknown>) =>
  anonymous(client, body).withGuard('web').loginAs(user);

async function resultsOf(request: ReturnType<typeof send>) {
  let response = await request;

  assert.strictEqual(response.status(), 200, JSON.stringify(response.body()));

  return response.body().meta.results;
}

async function assertStatus(status: number, request: ReturnType<typeof send>) {
  let response = await request;

  response.assertStatus(status);
}

const statuses = (results: { status: string }[]) => results.map(({ status }) => status);

const urls = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ original: `https://example.com/${i}` }));

async function withDomain() {
  let { user, account } = await createNewAccount();
  let domain = `${account.id.slice(0, 8)}.example.com`;

  await overridePlan(account, 'essentials');
  await CustomDomain.create({
    account_id: account.id,
    hostname: domain,
    verifiedAt: DateTime.utc(),
  });

  return { user, account, domain };
}

test.group('POST /v1/links/import', (group) => {
  setup(group);

  test('creates links that redirect from their old paths', async ({ client }) => {
    let { user, account, domain } = await withDomain();
    let results = await resultsOf(
      send(client, user, {
        domain: ` ${domain.toUpperCase()} `,
        links: [
          { original: 'https://example.com/a?b=c', path: 'spring' },
          { original: 'https://example.com' },
        ],
      })
    );

    assert.deepEqual(statuses(results), ['created', 'created']);
    assert.strictEqual(results[0].shortUrl, `https://${domain}/spring`);

    let [spring, coded] = await Promise.all(
      results.map(({ id }: { id: string }) => Link.findOrFail(id))
    );

    assert.strictEqual(results[1].shortUrl, `https://${domain}/${coded.encodedId}`);
    assert.strictEqual(coded.original, 'https://example.com/');
    assert.strictEqual(spring.owned_by, account.id);
    assert.strictEqual(spring.created_by, user.id);
    assert.strictEqual(spring.visits, 0);
    assert.isBelow(Math.abs(spring.createdAt.diffNow('seconds').seconds), 60);

    for (let path of ['spring', spring.encodedId]) {
      let redirect = await client
        .get(`/${path}`)
        .headers({ Accept: 'text/html', Host: domain })
        .redirects(0);

      redirect.assertStatus(302);
      redirect.assertHeader('location', 'https://example.com/a?b=c');
    }
  });

  test('uses the default domain without a domain', async ({ client }) => {
    let { user } = await createNewAccount();
    let results = await resultsOf(
      send(client, user, {
        links: [
          { original: 'https://example.com/' },
          { original: 'https://example.com/', path: 'a' },
        ],
      })
    );

    assert.deepEqual(statuses(results), ['created', 'error']);
    assert.include(results[0].shortUrl, `https://${DOMAIN}/`);
    assert.include(results[1].error.detail, 'custom domains');
  });

  test('a bad row gets an error, and the others are created', async ({ client }) => {
    let { user, account, domain } = await withDomain();
    let results = await resultsOf(
      send(client, user, {
        domain,
        links: [
          { original: 'https://example.com/', path: 'good' },
          { original: 'not a url' },
          { original: 'javascript:alert(1)' },
          { original: 'com.example.app://open' },
          { original: '' },
          null,
          'https://example.com/',
          { original: 'https://example.com/', path: 'a/b' },
          { original: 'https://example.com/', path: 'robots.txt' },
        ],
      })
    );

    assert.deepEqual(statuses(results), ['created', ...Array(8).fill('error')]);
    assert.deepEqual(
      results.slice(1).map(({ error }: { error: { status: string } }) => error.status),
      Array(8).fill('422')
    );
    assert.strictEqual(results[1].error.detail, 'Cannot parse URL, check the URL');
    assert.strictEqual(results[4].error.detail, 'Missing URL');
    assert.strictEqual(await linksThisMonth(account.id), 1);
  });

  test('the same import again creates nothing', async ({ client }) => {
    let { user, account, domain } = await withDomain();
    let links = [
      { original: 'https://example.com', path: 'one' },
      { original: 'https://example.com/2', path: 'two' },
    ];
    let first = await resultsOf(send(client, user, { domain, links }));
    let second = await resultsOf(send(client, user, { domain, links }));

    assert.deepEqual(statuses(second), ['exists', 'exists']);
    assert.deepEqual(
      second.map(({ shortUrl }: { shortUrl: string }) => shortUrl),
      first.map(({ shortUrl }: { shortUrl: string }) => shortUrl)
    );
    assert.strictEqual(await linksThisMonth(account.id), 2);
  });

  test('a path with another destination is an error', async ({ client }) => {
    let { user, account, domain } = await withDomain();

    await createLink(user, account, { domain, path: 'used', original: 'https://example.com/1' });
    await createLink(user, account, {
      domain,
      path: 'deleted',
      original: 'https://example.com/2',
      deletedAt: DateTime.utc(),
    });
    await createLink(user, account, { domain, path: 'old', original: 'https://example.com/old' });

    let results = await resultsOf(
      send(client, user, {
        domain,
        links: [
          { original: 'https://example.com/new', path: 'used' },
          { original: 'https://example.com/2', path: 'deleted' },
          { original: 'https://example.com/new', path: 'old' },
          { original: 'https://example.com/old', path: 'old' },
          { original: 'https://example.com/3', path: 'twice' },
          { original: 'https://example.com/3', path: 'twice' },
          { original: 'https://example.com/4', path: 'twice' },
        ],
      })
    );

    assert.deepEqual(statuses(results), [
      'error',
      'error',
      'error',
      'exists',
      'created',
      'exists',
      'error',
    ]);
    assert.strictEqual(results[0].error.status, '409');
    assert.include(results[0].error.detail, 'already used');
    assert.include(results[1].error.detail, 'deleted link');
  });

  test("a former account's link does not hold its path", async ({ client }) => {
    let { user, account, domain } = await withDomain();
    let next = await createNewAccount();

    await createLink(user, account, { domain, path: 'a', original: 'https://example.com/' });
    await overridePlan(next.account, 'essentials');
    await CustomDomain.query().where('hostname', domain).update({ account_id: next.account.id });

    let body = { domain, links: [{ original: 'https://example.com/', path: 'a' }] };
    let [first] = await resultsOf(send(client, next.user, body));
    let [second] = await resultsOf(send(client, next.user, body));

    assert.strictEqual(first.status, 'created');
    assert.strictEqual(second.status, 'exists');
    assert.strictEqual(second.id, first.id);
  });

  test('imports at once with the same paths leave no links without a path', async ({ client }) => {
    let { user, account, domain } = await withDomain();
    let links = urls(20).map((link, i) => ({ ...link, path: `p${i}` }));
    let both = await Promise.all([
      resultsOf(send(client, user, { domain, links })),
      resultsOf(send(client, user, { domain, links })),
    ]);

    assert.lengthOf(
      both.flat().filter(({ status }: { status: string }) => status === 'created'),
      20
    );
    assert.strictEqual(await linksThisMonth(account.id), 20);
    assert.lengthOf(await CustomLink.query().where('account_id', account.id), 20);
  });

  test('rows over the monthly limit get an error', async ({ client }) => {
    let { user, account } = await createNewAccount();

    await createLink(user, account);

    let results = await resultsOf(
      send(client, user, { links: [{ original: 'bad' }, ...urls(LIMIT)] })
    );

    assert.deepEqual(statuses(results), ['error', ...Array(LIMIT - 1).fill('created'), 'error']);
    assert.deepInclude(results.at(-1).error, {
      status: '402',
      detail: 'Monthly link limit reached',
    });
    assert.strictEqual(await linksThisMonth(account.id), LIMIT);
  });

  test('existing rows need no quota', async ({ client }) => {
    let { user, account, domain } = await withDomain();
    let link = { original: 'https://example.com/', path: 'kept' };

    await resultsOf(send(client, user, { domain, links: [link, ...urls(99)] }));

    let results = await resultsOf(send(client, user, { domain, links: [link, ...urls(1)] }));

    assert.deepEqual(statuses(results), ['exists', 'error']);
    assert.strictEqual(await linksThisMonth(account.id), 100);
  });

  test('imports at the same time stay within the limit', async ({ client }) => {
    let { user, account } = await createNewAccount();

    await Promise.all([1, 2, 3].map(() => resultsOf(send(client, user, { links: urls(LIMIT) }))));

    assert.strictEqual(await linksThisMonth(account.id), LIMIT);
  });

  test('takes 1 to 500 rows, with few queries', async ({ client }) => {
    let { user, account, domain } = await withDomain();

    await overridePlan(account, 'internal');

    for (let links of [undefined, null, {}, 'a', [], urls(501)]) {
      let response = await send(client, user, { domain, links });

      response.assertStatus(422);
      assert.include(response.body().errors[0].detail, '1 to 500');
    }

    let queries = 0;
    let count = () => queries++;
    let links = urls(500).map((link, i) => ({ ...link, path: `p${i}` }));

    db.connection().getWriteClient().on('query', count);

    let results = await resultsOf(send(client, user, { domain, links }));

    db.connection().getWriteClient().off('query', count);

    assert.deepEqual(new Set(statuses(results)), new Set(['created']));
    assert.isAbove(queries, 0);
    assert.isBelow(queries, 30);
  });

  test('refuses a domain that the account cannot use', async ({ client }) => {
    let { domain } = await withDomain();
    let other = await createNewAccount();

    await assertStatus(422, send(client, other.user, { domain, links: urls(1) }));
  });

  test('works before the domain is set up', async ({ client }) => {
    let { user, domain } = await withDomain();

    await CustomDomain.query().where('hostname', domain).update({ verified_at: null });

    let results = await resultsOf(send(client, user, { domain, links: urls(2) }));

    assert.deepEqual(statuses(results), ['created', 'created']);
  });

  test('needs a login or an API key with links:write', async ({ client }) => {
    let { user, account } = await createNewAccount();
    let membership = await AccountMembership.query().where('user_id', user.id).firstOrFail();
    let keyFor = async (scope: string) => {
      let key = await AccountMembership.apiKeys.create(membership, [scope]);

      return key.value!.release();
    };

    // Free destinations are for single links only.
    assertUnauthorized(
      await anonymous(client, { links: [{ original: 'https://limber.glimdown.com/' }] })
    );

    let readOnly = await anonymous(client, { links: urls(1) }).bearerToken(
      await keyFor('links:read')
    );

    readOnly.assertStatus(403);

    let allowed = await anonymous(client, { links: urls(1) }).bearerToken(
      await keyFor('links:write')
    );

    allowed.assertStatus(200);
    assert.strictEqual(await linksThisMonth(account.id), 1);
  });

  test("a member can import to the account, others can't", async ({ client }) => {
    let { account } = await createNewAccount();
    let member = await createNewAccount();
    let accountId = account.id;

    await assertStatus(404, send(client, member.user, { links: urls(1) }).qs({ accountId }));

    await AccountMembership.ensure({ accountId, userId: member.user.id });
    await resultsOf(send(client, member.user, { links: urls(1) }).qs({ accountId }));

    assert.strictEqual(await linksThisMonth(accountId), 1);
  });
});
