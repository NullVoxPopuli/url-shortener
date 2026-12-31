import { test } from '@japa/runner';
import { assert } from 'chai';
import type { ApiClient } from '@japa/api-client';
import type User from '#models/user';
import Account from '#models/account';
import AccountMembership from '#models/account_membership';
import { API_DOMAIN } from '#start/env';
import { overridePlan } from '#services/plan_override';
import { createNewAccount } from '#tests/db';
import { setup } from '#tests/helpers';

const jsonHeaders = {
  Accept: 'application/vnd.api+json',
  'Content-Type': 'application/vnd.api+json',
};

const getStatus = (client: ApiClient, accountId: string, user: User) =>
  client
    .get(`http://${API_DOMAIN}/api/v1/billing/status?accountId=${accountId}`)
    .headers(jsonHeaders)
    .withGuard('web')
    .loginAs(user);

const postPortal = (client: ApiClient, accountId: string, user: User) =>
  client
    .post(`http://${API_DOMAIN}/api/v1/billing/portal?accountId=${accountId}`)
    .headers(jsonHeaders)
    .withGuard('web')
    .loginAs(user);

const invite = (client: ApiClient, accountId: string, user: User) =>
  client
    .post(`http://${API_DOMAIN}/api/v1/accounts/${accountId}/invitations`)
    .headers(jsonHeaders)
    .withGuard('web')
    .loginAs(user);

/**
 * An owner with a personal account on `plan`, and an additional account
 * that the owner made.
 */
async function ownerWithAdditionalAccount(plan: string | null) {
  const owner = await createNewAccount({
    account: {
      stripeCustomerId: `cus_owner_${Math.random().toString(36).slice(2)}`,
      stripePaymentMethodLast4: '4242',
    },
  });

  if (plan) await overridePlan(owner.account, plan);

  const additional = await Account.create({
    name: 'Side project',
    admin_id: owner.user.id,
    isPersonal: false,
    isInternal: false,
  });

  await AccountMembership.ensure({
    accountId: additional.id,
    userId: owner.user.id,
    role: 'admin',
  });

  return { owner, additional };
}

test.group('Billing | additional accounts use the owner plan', (group) => {
  setup(group);

  test("an additional account reports its owner's plan", async ({ client }) => {
    const { owner, additional } = await ownerWithAdditionalAccount('pro');

    const response = await getStatus(client, additional.id, owner.user);

    response.assertStatus(200);

    const attributes = response.body().data.attributes;

    assert.strictEqual(response.body().data.id, additional.id);
    assert.strictEqual(attributes.plan.key, 'pro');
    assert.isTrue(attributes.hasActiveSubscription);
    assert.isTrue(attributes.canManageBilling);
    assert.strictEqual(attributes.stripe.customerId, owner.account.stripeCustomerId);
    assert.strictEqual(attributes.usage.remaining, 1000);
  });

  test("a teammate sees the plan, but not the owner's billing details", async ({ client }) => {
    const { owner, additional } = await ownerWithAdditionalAccount('pro');
    const teammate = await createNewAccount();

    await AccountMembership.ensure({ accountId: additional.id, userId: teammate.user.id });

    const response = await getStatus(client, additional.id, teammate.user);

    response.assertStatus(200);

    const attributes = response.body().data.attributes;

    assert.strictEqual(attributes.plan.key, 'pro');
    assert.isFalse(attributes.canManageBilling);
    assert.strictEqual(attributes.owner.name, owner.user.name);
    assert.isNull(attributes.stripe.customerId);
    assert.isNull(attributes.paymentMethod.last4);
  });

  test('a teammate cannot open the billing portal', async ({ client }) => {
    const { additional } = await ownerWithAdditionalAccount('pro');
    const teammate = await createNewAccount();

    await AccountMembership.ensure({ accountId: additional.id, userId: teammate.user.id });

    const response = await postPortal(client, additional.id, teammate.user);

    response.assertStatus(403);
  });

  test("teammates on an additional account follow the owner's plan", async ({ client }) => {
    const paid = await ownerWithAdditionalAccount('pro');
    const unpaid = await ownerWithAdditionalAccount(null);

    const allowed = await invite(client, paid.additional.id, paid.owner.user);
    const refused = await invite(client, unpaid.additional.id, unpaid.owner.user);

    allowed.assertStatus(201);
    refused.assertStatus(402);
  });
});
