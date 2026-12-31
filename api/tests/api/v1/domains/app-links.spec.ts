import { test } from '@japa/runner';
import { DateTime } from 'luxon';
import { assert } from 'chai';
import type { ApiClient } from '@japa/api-client';
import type Account from '#models/account';
import AccountMembership from '#models/account_membership';
import CustomDomain from '#models/custom_domain';
import type User from '#models/user';
import { overagesFor } from '#services/downgrade_overages';
import { overridePlan } from '#services/plan_override';
import { PLANS } from '#services/plans';
import { API_DOMAIN, DOMAIN } from '#start/env';
import { createLink, createNewAccount } from '#tests/db';
import { setup } from '#tests/helpers';

const APPLE = '/.well-known/apple-app-site-association';
const ANDROID = '/.well-known/assetlinks.json';

const IOS_APP_ID = 'ABCDE12345.com.example.app';
const FINGERPRINT = Array.from({ length: 32 }, (_, i) => (i + 160).toString(16)).join(':');
const ANDROID_APP = { packageName: 'com.example.app', fingerprints: [FINGERPRINT.toUpperCase()] };

const jsonHeaders = {
  Accept: 'application/vnd.api+json',
  'Content-Type': 'application/vnd.api+json',
};

const patch = (
  client: ApiClient,
  user: User,
  id: number,
  attributes: Record<string, unknown>,
  accountId?: string
) =>
  client
    .patch(`http://${API_DOMAIN}/api/v1/domains/${id}${accountId ? `?accountId=${accountId}` : ''}`)
    .json({ data: { type: 'custom-domain', id: String(id), attributes } })
    .headers(jsonHeaders)
    .withGuard('web')
    .loginAs(user);

const getFile = (client: ApiClient, path: string, hostname: string) =>
  client.get(path).headers({ Host: hostname }).redirects(0);

function createDomain(account: Account, overrides?: Partial<InstanceType<typeof CustomDomain>>) {
  return CustomDomain.create({
    account_id: account.id,
    hostname: `go.${account.id.slice(0, 8)}.example.com`,
    verifiedAt: DateTime.utc(),
    ...overrides,
  });
}

async function proAccount() {
  const { user, account } = await createNewAccount();

  await overridePlan(account, 'pro');

  return { user, account };
}

test.group('Custom domains | app links | PATCH', (group) => {
  setup(group);

  test('sets the apps, and shows them on the domain', async ({ client }) => {
    const { user, account } = await proAccount();
    const domain = await createDomain(account);

    const response = await patch(client, user, domain.id, {
      iosAppIds: [IOS_APP_ID, ` ${IOS_APP_ID} `],
      androidApps: [{ packageName: 'com.example.app', fingerprints: [FINGERPRINT] }],
    });

    response.assertStatus(200);
    assert.deepEqual(response.body().data.attributes.iosAppIds, [IOS_APP_ID]);
    assert.deepEqual(response.body().data.attributes.androidApps, [ANDROID_APP]);
    assert.isTrue(response.body().data.attributes.isActive);

    const list = await client
      .get(`http://${API_DOMAIN}/api/v1/domains`)
      .headers(jsonHeaders)
      .withGuard('web')
      .loginAs(user);

    assert.deepEqual(list.body().data[0].attributes.iosAppIds, [IOS_APP_ID]);
    assert.deepEqual(list.body().data[0].attributes.androidApps, [ANDROID_APP]);
  });

  test('a list that is left out stays, and an empty one clears', async ({ client }) => {
    const { user, account } = await proAccount();
    const domain = await createDomain(account, {
      iosAppIds: [IOS_APP_ID],
      androidApps: [ANDROID_APP],
    });

    const response = await patch(client, user, domain.id, { iosAppIds: [] });

    response.assertStatus(200);
    assert.deepEqual(response.body().data.attributes.iosAppIds, []);
    assert.deepEqual(response.body().data.attributes.androidApps, [ANDROID_APP]);

    await domain.refresh();

    assert.deepEqual(domain.iosAppIds, []);
    assert.deepEqual(domain.androidApps, [ANDROID_APP]);
  });

  test('the hostname cannot be changed', async ({ client }) => {
    const { user, account } = await proAccount();
    const domain = await createDomain(account);

    const response = await patch(client, user, domain.id, { hostname: 'other.example.com' });

    response.assertStatus(200);
    assert.strictEqual(response.body().data.attributes.hostname, domain.hostname);
  });

  test('invalid values → 422', async ({ client }) => {
    const { user, account } = await proAccount();
    const domain = await createDomain(account);
    const android = (overrides: object) => ({ androidApps: [{ ...ANDROID_APP, ...overrides }] });

    const invalid = [
      { iosAppIds: IOS_APP_ID },
      { iosAppIds: ['com.example.app'] },
      { iosAppIds: ['abcde12345.com.example.app'] },
      { iosAppIds: ['ABCDE12345.'] },
      { iosAppIds: ['ABCDE12345.com.*'] },
      { iosAppIds: [null] },
      { iosAppIds: Array.from({ length: 11 }, (_, i) => `ABCDE12345.app${i}`) },
      { androidApps: ['com.example.app'] },
      { androidApps: [null] },
      { androidApps: [ANDROID_APP, ANDROID_APP] },
      android({ packageName: 'example' }),
      android({ packageName: 'com.1example' }),
      android({ packageName: 'com.example-app' }),
      android({ fingerprints: [] }),
      android({ fingerprints: undefined }),
      android({ fingerprints: [FINGERPRINT.replaceAll(':', '')] }),
      android({ fingerprints: [FINGERPRINT.slice(3)] }),
      android({ fingerprints: [FINGERPRINT.replace('a0', 'g0')] }),
      android({ fingerprints: Array(11).fill(FINGERPRINT) }),
    ];

    for (const attributes of invalid) {
      const response = await patch(client, user, domain.id, attributes);

      assert.strictEqual(response.status(), 422, JSON.stringify(attributes));
    }
  });

  test('plans without app links → 402', async ({ client }) => {
    const { user, account } = await createNewAccount();
    const domain = await createDomain(account);

    for (const plan of ['none', 'base', 'essentials'] as const) {
      if (plan !== 'none') await overridePlan(account, plan);

      const ios = await patch(client, user, domain.id, { iosAppIds: [IOS_APP_ID] });
      const android = await patch(client, user, domain.id, { androidApps: [ANDROID_APP] });

      ios.assertStatus(402);
      android.assertStatus(402);
    }
  });

  test('Vast and internal accounts have app links', async ({ client }) => {
    const vast = await createNewAccount();
    const internal = await createNewAccount({ account: { isInternal: true } });

    await overridePlan(vast.account, 'vast');

    for (const { user, account } of [vast, internal]) {
      const domain = await createDomain(account);
      const response = await patch(client, user, domain.id, { iosAppIds: [IOS_APP_ID] });

      response.assertStatus(200);
    }
  });

  test('after a downgrade, apps can be removed but not added or changed', async ({ client }) => {
    const { user, account } = await createNewAccount();
    const second = { ...ANDROID_APP, packageName: 'com.example.second' };
    const domain = await createDomain(account, {
      iosAppIds: [IOS_APP_ID],
      androidApps: [ANDROID_APP, second],
    });

    await overridePlan(account, 'essentials');

    const other = [FINGERPRINT.toUpperCase().replace('A0', 'FF')];
    const changed = await patch(client, user, domain.id, {
      androidApps: [{ ...ANDROID_APP, fingerprints: other }, second],
    });

    changed.assertStatus(402);

    const removed = await patch(client, user, domain.id, { androidApps: [second] });

    removed.assertStatus(200);
    assert.deepEqual(removed.body().data.attributes.androidApps, [second]);

    const cleared = await patch(client, user, domain.id, { iosAppIds: [], androidApps: [] });

    cleared.assertStatus(200);
    assert.deepEqual(cleared.body().data.attributes.iosAppIds, []);
  });

  test('only admins of the account can change it', async ({ client }) => {
    const { account } = await proAccount();
    const member = await createNewAccount();
    const outsider = await createNewAccount();
    const domain = await createDomain(account);

    await AccountMembership.create({
      account_id: account.id,
      user_id: member.user.id,
      role: 'member',
    });

    const attributes = { iosAppIds: [IOS_APP_ID] };
    const asMember = await patch(client, member.user, domain.id, attributes, account.id);
    const asOutsider = await patch(client, outsider.user, domain.id, attributes);
    const anonymous = await client
      .patch(`http://${API_DOMAIN}/api/v1/domains/${domain.id}`)
      .json({ data: { type: 'custom-domain', id: String(domain.id), attributes } })
      .headers(jsonHeaders);

    asMember.assertStatus(403);
    asOutsider.assertStatus(404);
    anonymous.assertStatus(401);
  });
});

test.group('Custom domains | app links | files', (group) => {
  setup(group);

  test('serves both files', async ({ client }) => {
    const { account } = await proAccount();
    const { hostname } = await createDomain(account, {
      iosAppIds: [IOS_APP_ID],
      androidApps: [ANDROID_APP],
    });

    const apple = await getFile(client, APPLE, hostname);
    const android = await getFile(client, ANDROID, hostname);

    for (const response of [apple, android]) {
      response.assertStatus(200);
      assert.match(response.header('content-type')!, /^application\/json/);
      response.assertHeader('cache-control', 'max-age=3600');
    }

    assert.deepEqual(apple.body(), {
      applinks: {
        details: [
          {
            appIDs: [IOS_APP_ID],
            components: [{ '/': '/.well-known/*', exclude: true }, { '/': '/*' }],
          },
        ],
      },
    });
    assert.deepEqual(android.body(), [
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: 'com.example.app',
          sha256_cert_fingerprints: [FINGERPRINT.toUpperCase()],
        },
      },
    ]);
  });

  test('404 for a platform without apps', async ({ client }) => {
    const { account } = await proAccount();
    const { hostname } = await createDomain(account, { iosAppIds: [IOS_APP_ID] });

    const apple = await getFile(client, APPLE, hostname);
    const android = await getFile(client, ANDROID, hostname);

    apple.assertStatus(200);
    android.assertStatus(404);
    android.assertHeader('cache-control', 'no-store');
  });

  test('404 on unknown and unverified domains, and on our own', async ({ client }) => {
    const { account } = await proAccount();
    const apps = { iosAppIds: [IOS_APP_ID], androidApps: [ANDROID_APP] };
    const { hostname } = await createDomain(account, { ...apps, verifiedAt: null });

    for (const host of [hostname, 'unknown.example.com', DOMAIN, `docs.${DOMAIN}`]) {
      const apple = await getFile(client, APPLE, host);
      const android = await getFile(client, ANDROID, host);

      apple.assertStatus(404);
      android.assertStatus(404);
    }
  });

  test('404 for a domain over the plan limit', async ({ client }) => {
    const { account } = await proAccount();
    const hostnames = ['a', 'b', 'c', 'd'].map((name) => `${name}.${account.id}.example.com`);

    for (const hostname of hostnames) {
      await createDomain(account, { hostname, iosAppIds: [IOS_APP_ID] });
    }

    const third = await getFile(client, APPLE, hostnames[2]);
    const fourth = await getFile(client, APPLE, hostnames[3]);

    third.assertStatus(200);
    fourth.assertStatus(404);
  });

  test('404 on a plan without app links, until an upgrade', async ({ client }) => {
    const { account } = await proAccount();
    const { hostname } = await createDomain(account, {
      iosAppIds: [IOS_APP_ID],
      androidApps: [ANDROID_APP],
    });

    for (const plan of ['essentials', 'base'] as const) {
      await overridePlan(account, plan);

      for (const path of [APPLE, ANDROID]) {
        const response = await getFile(client, path, hostname);

        response.assertStatus(404);
        response.assertHeader('cache-control', 'no-store');
      }
    }

    await overridePlan(account, 'pro');

    const response = await getFile(client, APPLE, hostname);

    response.assertStatus(200);
  });

  test('stops when the subscription ends or the paid time runs out', async ({ client }) => {
    const [, essentials, pro] = PLANS;
    const now = Math.floor(Date.now() / 1000);
    const { account } = await createNewAccount({
      account: {
        stripeCustomerId: 'cus_app_links',
        stripeSubscriptionStatus: 'active',
        stripePriceId: pro.prices.month.id,
      },
    });
    const { hostname } = await createDomain(account, { iosAppIds: [IOS_APP_ID] });
    const assertFile = async (status: number, changes: Partial<InstanceType<typeof Account>>) => {
      await account.merge(changes).save();

      const response = await getFile(client, APPLE, hostname);

      response.assertStatus(status);
    };

    await assertFile(200, {});
    await assertFile(404, { stripeSubscriptionStatus: 'canceled' });

    // A downgrade from Pro to Essentials keeps Pro until the paid time ends.
    await assertFile(200, {
      stripeSubscriptionStatus: 'active',
      stripePriceId: essentials.prices.month.id,
      stripeDowngradedFromPriceId: pro.prices.month.id,
      stripeDowngradedUntil: now + 1000,
    });

    const overages = await overagesFor(account, essentials);

    assert.deepInclude(overages, { resource: 'appDomains', used: 1, limit: 0 });

    const onPro = await overagesFor(account, pro);

    assert.isEmpty(onPro.filter((overage) => overage.resource === 'appDomains'));

    await assertFile(404, { stripeDowngradedUntil: now - 1 });
  });

  test('an app can read the destination, which counts the visit', async ({ client }) => {
    const { user, account } = await proAccount();
    const { hostname } = await createDomain(account, { iosAppIds: [IOS_APP_ID] });
    const link = await createLink(user, account, {
      original: 'https://example.com/spring-sale',
      domain: hostname,
    });

    const response = await client
      .get(`/${link.encodedId}`)
      .headers({ Host: hostname, Accept: '*/*' })
      .redirects(0);

    response.assertStatus(302);
    response.assertHeader('location', 'https://example.com/spring-sale');

    await link.refresh();

    assert.strictEqual(link.visits, 1);
  });
});
