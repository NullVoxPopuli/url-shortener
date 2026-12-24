import { test } from '@japa/runner';
import { assert } from 'chai';
import type { ApiClient } from '@japa/api-client';
import type User from '#models/user';
import Account from '#models/account';
import AccountMembership from '#models/account_membership';
import { glimdownOwner } from '#consts';
import { API_DOMAIN } from '#start/env';
import { createLink, createNewAccount } from '#tests/db';
import { setup } from '#tests/helpers';
import { linkDoc } from '#tests/jsonapi';
import { NO_SUBSCRIPTION_PLAN } from '#services/plans';

const post = (user: User, client: ApiClient, body = {}) =>
  client
    .post(`http://${API_DOMAIN}/v1/links`)
    .json(linkDoc(body))
    .header('Accept', 'application/vnd.api+json')
    .header('Content-Type', 'application/vnd.api+json')
    .withGuard('web')
    .loginAs(user);

test.group('POST /v1/links [quota]', (group) => {
  setup(group);

  test('an account under its limit can create', async ({ client }) => {
    let { user } = await createNewAccount();

    let response = await post(user, client, { originalUrl: 'https://emberjs.com' });

    response.assertStatus(201);
  });

  test('an account at its limit gets a 402', async ({ client }) => {
    let { user, account } = await createNewAccount();

    for (let i = 0; i < NO_SUBSCRIPTION_PLAN.monthlyLinkLimit; i++) {
      await createLink(user, account, `https://example.com/${i}`);
    }

    let response = await post(user, client, { originalUrl: 'https://emberjs.com' });

    response.assertStatus(402);

    let { errors } = response.body();

    assert.strictEqual(errors[0].status, '402');
    assert.strictEqual(errors[0].detail, 'Monthly link limit reached');
  });

  test('a free (unlimited) account is never limited', async ({ client }) => {
    let { user, account } = await createNewAccount({ account: { isInternal: true } });

    for (let i = 0; i < NO_SUBSCRIPTION_PLAN.monthlyLinkLimit; i++) {
      await createLink(user, account, `https://example.com/${i}`);
    }

    let response = await post(user, client, { originalUrl: 'https://emberjs.com' });

    response.assertStatus(201);
  });

  test('the glimdown account is internal and has no link limit', async ({ client }) => {
    let glimdown = await Account.findOrFail(glimdownOwner.id);
    let { user } = await createNewAccount();

    await AccountMembership.ensure({ accountId: glimdown.id, userId: user.id });

    for (let i = 0; i < NO_SUBSCRIPTION_PLAN.monthlyLinkLimit; i++) {
      await createLink(user, glimdown, `https://example.com/${i}`);
    }

    let created = await post(user, client, { originalUrl: 'https://emberjs.com' }).qs({
      accountId: glimdown.id,
    });

    created.assertStatus(201);

    let status = await client
      .get(`http://${API_DOMAIN}/v1/billing/status`)
      .qs({ accountId: glimdown.id })
      .header('Accept', 'application/vnd.api+json')
      .withGuard('web')
      .loginAs(user);

    status.assertStatus(200);

    let { isInternal, plan, usage } = status.body().data.attributes;

    assert.isTrue(Boolean(isInternal));
    assert.strictEqual(plan.key, 'internal');
    assert.isNull(plan.monthlyLinkLimit);
    assert.isNull(usage.remaining);
  });
});
