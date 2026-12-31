import { test } from '@japa/runner';
import { assert } from 'chai';
import { DateTime } from 'luxon';
import type { ApiClient } from '@japa/api-client';
import type User from '#models/user';
import CustomDomain from '#models/custom_domain';
import Link from '#models/link';
import LinkEdit from '#models/link_edit';
import LinkTarget from '#models/link_target';
import LinkVisit from '#models/link_visit';
import { API_DOMAIN, DOMAIN } from '#start/env';
import { createLink, createNewAccount } from '#tests/db';
import { setup } from '#tests/helpers';
import { clientFor, doc } from '#tests/jsonapi';
import { USER_AGENTS } from '#tests/user_agents';
import { overridePlan } from '#services/plan_override';
import type { PlanKey } from '#services/plans';

const ENDPOINT = `http://${API_DOMAIN}/api/v1/links`;
const ORIGINAL = 'https://example.com/';
const IOS = 'https://apps.apple.com/app/id123456789';
const ANDROID = 'https://play.google.com/store/apps/details?id=com.example';

const post = (client: ApiClient, user: User, attributes: Record<string, unknown>) =>
  clientFor(client, ENDPOINT)
    .post(doc('link', { original: ORIGINAL, ...attributes }))
    .withGuard('web')
    .loginAs(user);

const patch = (client: ApiClient, user: User, id: string, attributes: Record<string, unknown>) =>
  client
    .patch(`${ENDPOINT}/${id}`)
    .json({ data: { type: 'link', id, attributes } })
    .header('Accept', 'application/vnd.api+json')
    .header('Content-Type', 'application/vnd.api+json')
    .withGuard('web')
    .loginAs(user);

const follow = (client: ApiClient, id: string, userAgent: string, host = DOMAIN) =>
  client
    .get(`/${id}`)
    .headers({ Accept: 'text/html', Host: host, 'User-Agent': userAgent })
    .redirects(0);

async function accountOn(plan: PlanKey | 'internal' | 'none') {
  let created = await createNewAccount({ account: { isInternal: plan === 'internal' } });

  if (plan !== 'internal' && plan !== 'none') await overridePlan(created.account, plan);

  return created;
}

test.group('POST /v1/links [device destinations]', (group) => {
  setup(group);

  for (let plan of ['pro', 'vast', 'internal'] as const) {
    test(`${plan} can set them, without spending an edit`, async ({ client }) => {
      let { user } = await accountOn(plan);
      let response = await post(client, user, { iosUrl: IOS, androidUrl: ANDROID });

      response.assertStatus(201);

      let { id, attributes } = response.body().data;

      assert.strictEqual(attributes.original, ORIGINAL);
      assert.strictEqual(attributes.iosUrl, IOS);
      assert.strictEqual(attributes.androidUrl, ANDROID);
      assert.lengthOf(await LinkEdit.query().where('link_id', id), 0);
    });
  }

  for (let plan of ['none', 'base', 'essentials'] as const) {
    test(`${plan} → 402 for either one, and no link`, async ({ client }) => {
      let { user, account } = await accountOn(plan);

      for (let attributes of [{ iosUrl: IOS }, { androidUrl: ANDROID }]) {
        let response = await post(client, user, attributes);

        response.assertStatus(402);
      }

      assert.lengthOf(await Link.query().where('owned_by', account.id), 0);
    });
  }

  test('null and empty values need no plan', async ({ client }) => {
    let { user } = await accountOn('none');
    let response = await post(client, user, { iosUrl: null, androidUrl: '' });

    response.assertStatus(201);
    assert.isNull(response.body().data.attributes.iosUrl);
    assert.isNull(response.body().data.attributes.androidUrl);
  });

  test('only http and https URLs', async ({ client }) => {
    let { user } = await accountOn('pro');

    for (let url of ['not a url', 'javascript:alert(1)', 'myapp://open', 'intent://x#Intent;end']) {
      for (let attributes of [{ iosUrl: url }, { androidUrl: url }]) {
        let response = await post(client, user, attributes);

        response.assertStatus(422);
      }
    }
  });

  test('an anonymous glimdown link cannot have them', async ({ client }) => {
    let before = await Link.all();
    let response = await clientFor(client, ENDPOINT).post(
      doc('link', { original: 'https://limber.glimdown.com', iosUrl: IOS })
    );

    response.assertStatus(401);
    assert.lengthOf(await Link.all(), before.length);
  });
});

test.group('PATCH /v1/links/:id [device destinations]', (group) => {
  setup(group);

  test('several fields spend one edit, which records the previous values', async ({ client }) => {
    let { user, account } = await accountOn('pro');
    let link = await createLink(user, account, { original: ORIGINAL, iosUrl: IOS });

    let response = await patch(client, user, link.id, {
      original: 'https://example.com/new',
      iosUrl: 'https://example.com/ios',
      androidUrl: ANDROID,
    });

    response.assertStatus(200);
    assert.strictEqual(response.body().data.attributes.iosUrl, 'https://example.com/ios');
    assert.strictEqual(response.body().data.attributes.androidUrl, ANDROID);

    let edits = await LinkEdit.query().where('link_id', link.id);

    assert.lengthOf(edits, 1);
    assert.strictEqual(edits[0].previousOriginal, ORIGINAL);
    assert.strictEqual(edits[0].previousIosUrl, IOS);
    assert.isNull(edits[0].previousAndroidUrl);
  });

  test('null clears one and leaves the other', async ({ client }) => {
    let { user, account } = await accountOn('pro');
    let link = await createLink(user, account, { iosUrl: IOS, androidUrl: ANDROID });

    let response = await patch(client, user, link.id, { iosUrl: null });

    response.assertStatus(200);
    assert.isNull(response.body().data.attributes.iosUrl);
    assert.strictEqual(response.body().data.attributes.androidUrl, ANDROID);
    assert.lengthOf(await LinkEdit.query().where('link_id', link.id), 1);
  });

  test('the same values spend no edit', async ({ client }) => {
    let { user, account } = await accountOn('pro');
    let link = await createLink(user, account, { iosUrl: IOS });

    let response = await patch(client, user, link.id, { iosUrl: IOS, androidUrl: null });

    response.assertStatus(200);
    assert.lengthOf(await LinkEdit.query().where('link_id', link.id), 0);
  });

  test('a javascript: URL → 422', async ({ client }) => {
    let { user, account } = await accountOn('pro');
    let link = await createLink(user, account);

    for (let name of ['iosUrl', 'androidUrl']) {
      let response = await patch(client, user, link.id, { [name]: 'javascript:alert(1)' });

      response.assertStatus(422);
    }
  });

  for (let plan of ['none', 'base', 'essentials'] as const) {
    test(`${plan} → 402, link unchanged`, async ({ client }) => {
      let { user, account } = await accountOn(plan);
      let link = await createLink(user, account);

      let response = await patch(client, user, link.id, { iosUrl: IOS });

      response.assertStatus(402);

      assert.isEmpty(await LinkTarget.query().where('link_id', link.id));
    });
  }
});

test.group('GET /:link [device destinations]', () => {
  test('each device goes to its own destination, and counts as a visit', async ({ client }) => {
    let { user, account } = await createNewAccount();
    let link = await createLink(user, account, {
      original: ORIGINAL,
      iosUrl: IOS,
      androidUrl: ANDROID,
    });

    for (let [userAgent, destination] of [
      [USER_AGENTS.iphone, IOS],
      [USER_AGENTS.android, ANDROID],
      [USER_AGENTS.windows, ORIGINAL],
      [USER_AGENTS.modernIpad, ORIGINAL],
    ]) {
      let response = await follow(client, link.encodedId, userAgent);

      response.assertStatus(302);
      response.assertHeader('location', destination);
      response.assertHeader('cache-control', 'no-store');
    }

    assert.lengthOf(await LinkVisit.query().where('link_id', link.id), 4);
  });

  test('a device without its own destination goes to `original`', async ({ client }) => {
    let { user, account } = await createNewAccount();
    let iosOnly = await createLink(user, account, { original: ORIGINAL, iosUrl: IOS });
    let androidOnly = await createLink(user, account, { original: ORIGINAL, androidUrl: ANDROID });

    let onAndroid = await follow(client, iosOnly.encodedId, USER_AGENTS.android);
    let onIphone = await follow(client, androidOnly.encodedId, USER_AGENTS.iphone);

    onAndroid.assertHeader('location', ORIGINAL);
    onIphone.assertHeader('location', ORIGINAL);
  });

  test('they keep working after a downgrade', async ({ client }) => {
    let { user, account } = await accountOn('pro');
    let link = await createLink(user, account, { iosUrl: IOS });

    await overridePlan(account, 'base');

    let response = await follow(client, link.encodedId, USER_AGENTS.iphone);

    response.assertHeader('location', IOS);
  });

  test('an expired or deleted link → 404 on every device', async ({ client }) => {
    let { user, account } = await createNewAccount();
    let expired = await createLink(user, account, {
      iosUrl: IOS,
      expiresAt: DateTime.utc().minus({ days: 1 }),
    });
    let deleted = await createLink(user, account, { iosUrl: IOS, deletedAt: DateTime.utc() });

    for (let link of [expired, deleted]) {
      let response = await follow(client, link.encodedId, USER_AGENTS.iphone);

      response.assertStatus(404);
    }
  });

  test("a custom domain's link works only on that domain", async ({ client }) => {
    let { user, account } = await accountOn('pro');
    let hostname = 'go.device-destinations.example';

    await CustomDomain.create({ account_id: account.id, hostname, verifiedAt: DateTime.utc() });

    let link = await createLink(user, account, { domain: hostname, iosUrl: IOS });

    let elsewhere = await follow(client, link.encodedId, USER_AGENTS.iphone);
    elsewhere.assertStatus(404);

    let response = await follow(client, link.encodedId, USER_AGENTS.iphone, hostname);
    response.assertHeader('location', IOS);
  });
});
