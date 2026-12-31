import { test } from '@japa/runner';
import { assert } from 'chai';
import type { ApiClient } from '@japa/api-client';
import type Account from '#models/account';
import type User from '#models/user';
import AccountMembership from '#models/account_membership';
import Link from '#models/link';
import { API_DOMAIN } from '#start/env';
import { overridePlan } from '#services/plan_override';
import { createLink, createNewAccount } from '#tests/db';
import { setup } from '#tests/helpers';

const jsonApi = {
  Accept: 'application/vnd.api+json',
  'Content-Type': 'application/vnd.api+json',
};

const url = (path: string, account: Account) =>
  `http://${API_DOMAIN}/api/v1/${path}?accountId=${account.id}`;

const patch = (client: ApiClient, user: User, account: Account, link: Link) =>
  client
    .patch(url(`links/${link.id}`, account))
    .json({
      data: { type: 'link', id: link.id, attributes: { original: 'https://example.com/new' } },
    })
    .headers(jsonApi)
    .withGuard('web')
    .loginAs(user);

const destroy = (client: ApiClient, user: User, account: Account, link: Link) =>
  client
    .delete(url(`links/${link.id}`, account))
    .headers(jsonApi)
    .withGuard('web')
    .loginAs(user);

const list = (client: ApiClient, user: User, account: Account) =>
  client.get(url('links', account)).headers(jsonApi).withGuard('web').loginAs(user);

/**
 * An admin's account with one teammate, and one link from each of them.
 */
async function sharedAccount() {
  let admin = await createNewAccount();
  let teammate = await createNewAccount();

  await overridePlan(admin.account, 'pro');
  await AccountMembership.ensure({ accountId: admin.account.id, userId: teammate.user.id });

  let adminLink = await createLink(admin.user, admin.account, 'https://example.com/admin');
  let teammateLink = await createLink(teammate.user, admin.account, 'https://example.com/mate');

  return {
    account: admin.account,
    admin: admin.user,
    teammate: teammate.user,
    adminLink,
    teammateLink,
  };
}

test.group('Links | who can change a link', (group) => {
  setup(group);

  test('a member cannot edit or delete a link someone else made', async ({ client }) => {
    let { account, teammate, adminLink } = await sharedAccount();

    let edited = await patch(client, teammate, account, adminLink);
    let deleted = await destroy(client, teammate, account, adminLink);

    edited.assertStatus(403);
    deleted.assertStatus(403);

    await adminLink.refresh();
    assert.strictEqual(adminLink.original, 'https://example.com/admin');
  });

  test('a member can edit and delete their own link', async ({ client }) => {
    let { account, teammate, teammateLink } = await sharedAccount();

    let edited = await patch(client, teammate, account, teammateLink);
    let deleted = await destroy(client, teammate, account, teammateLink);

    edited.assertStatus(200);
    deleted.assertStatus(200);
    assert.isNull(await Link.find(teammateLink.id));
  });

  test("an admin can edit and delete a teammate's link", async ({ client }) => {
    let { account, admin, teammateLink } = await sharedAccount();

    let edited = await patch(client, admin, account, teammateLink);
    let deleted = await destroy(client, admin, account, teammateLink);

    edited.assertStatus(200);
    deleted.assertStatus(200);
  });

  test('each link says whether the caller can change it', async ({ client }) => {
    let { account, admin, teammate, adminLink, teammateLink } = await sharedAccount();

    let canChange = async (user: User) => {
      let response = await list(client, user, account);

      response.assertStatus(200);

      let byId = new Map<string, boolean>(
        response.body().data.map((link: any) => [link.id, link.attributes.canChange])
      );

      return [byId.get(adminLink.id), byId.get(teammateLink.id)];
    };

    assert.deepEqual(await canChange(admin), [true, true]);
    assert.deepEqual(await canChange(teammate), [false, true]);
  });
});
