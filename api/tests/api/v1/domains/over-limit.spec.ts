import { test } from '@japa/runner';
import { DateTime } from 'luxon';
import { assert } from 'chai';
import type { ApiClient } from '@japa/api-client';
import type User from '#models/user';
import CustomDomain from '#models/custom_domain';
import { API_DOMAIN } from '#start/env';
import { overridePlan } from '#services/plan_override';
import { createLink, createNewAccount } from '#tests/db';
import { setup } from '#tests/helpers';
import { linkDoc } from '#tests/jsonapi';

const jsonHeaders = {
  Accept: 'application/vnd.api+json',
  'Content-Type': 'application/vnd.api+json',
};

const get = (client: ApiClient, user: User, path: string) =>
  client
    .get(`http://${API_DOMAIN}/api/v1/${path}`)
    .headers(jsonHeaders)
    .withGuard('web')
    .loginAs(user);

const postLink = (client: ApiClient, user: User, domain: string) =>
  client
    .post(`http://${API_DOMAIN}/api/v1/links`)
    .json(linkDoc({ originalUrl: 'https://emberjs.com', domain }))
    .headers(jsonHeaders)
    .withGuard('web')
    .loginAs(user);

const visit = (client: ApiClient, hostname: string, id: string) =>
  client.get(`/${id}`).headers({ Accept: 'text/html', Host: hostname }).redirects(0);

/**
 * Three domains on Pro, then a downgrade to Essentials, which allows two.
 * The newest domain is over the limit.
 */
async function downgradedWithThreeDomains() {
  const { user, account } = await createNewAccount();
  const suffix = `${account.id.slice(0, 8)}.example.com`;
  const [one, two, three] = ['one', 'two', 'three'].map((name) => `${name}.${suffix}`);

  await overridePlan(account, 'pro');

  for (const hostname of [one, two, three]) {
    await CustomDomain.create({
      account_id: account.id,
      hostname,
      verifiedAt: DateTime.utc(),
    });
  }

  const kept = await createLink(user, account, { domain: one });
  const over = await createLink(user, account, { domain: three });

  await overridePlan(account, 'essentials');

  return { user, account, kept, over, hostnames: { one, two, three } };
}

test.group('Custom domains | over the plan limit', (group) => {
  setup(group);

  test('the newest domains past the limit are inactive', async ({ client }) => {
    const { user, hostnames } = await downgradedWithThreeDomains();

    const response = await get(client, user, 'domains');

    response.assertStatus(200);
    assert.deepEqual(
      response
        .body()
        .data.map((domain: any) => [domain.attributes.hostname, domain.attributes.isActive]),
      [
        [hostnames.one, true],
        [hostnames.two, true],
        [hostnames.three, false],
      ]
    );
  });

  test('new links cannot use an inactive domain', async ({ client }) => {
    const { user, hostnames } = await downgradedWithThreeDomains();

    const refused = await postLink(client, user, hostnames.three);
    const allowed = await postLink(client, user, hostnames.one);

    refused.assertStatus(402);
    allowed.assertStatus(201);
  });

  test('links on an inactive domain do not redirect, and say so', async ({ client }) => {
    const { user, kept, over, hostnames } = await downgradedWithThreeDomains();

    const keptVisit = await visit(client, hostnames.one, kept.encodedId);
    const overVisit = await visit(client, hostnames.three, over.encodedId);

    keptVisit.assertStatus(302);
    overVisit.assertStatus(404);

    const list = await get(client, user, 'links');
    const isActive = new Map(
      list.body().data.map((link: any) => [link.id, link.attributes.isActive])
    );

    assert.isTrue(isActive.get(kept.id));
    assert.isFalse(isActive.get(over.id));
  });

  test('an upgrade turns the domain back on', async ({ client }) => {
    const { account, over, hostnames } = await downgradedWithThreeDomains();

    await overridePlan(account, 'pro');

    const response = await visit(client, hostnames.three, over.encodedId);

    response.assertStatus(302);
  });
});
