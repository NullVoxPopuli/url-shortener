import { test } from '@japa/runner';
import { assert } from 'chai';
import { DateTime } from 'luxon';
import type { ApiClient } from '@japa/api-client';
import type User from '#models/user';
import AccountMembership from '#models/account_membership';
import Link from '#models/link';
import LinkEdit from '#models/link_edit';
import LinkVisit from '#models/link_visit';
import { API_DOMAIN, DOMAIN } from '#start/env';
import { createLink, createNewAccount } from '#tests/db';
import { setup } from '#tests/helpers';
import { eraseOldDeletedLinks } from '#services/deleted_links';
import { editQuotaForAccount, quotaForAccount } from '#services/link_quota';

const send = (
  client: ApiClient,
  user: User,
  method: 'get' | 'post' | 'patch' | 'delete',
  path: string
) =>
  client[method](`http://${API_DOMAIN}/api/v1/links${path}`)
    .header('Accept', 'application/vnd.api+json')
    .header('Content-Type', 'application/vnd.api+json')
    .withGuard('web')
    .loginAs(user);

const visit = (client: ApiClient, link: Link) =>
  client.get(`/${link.encodedId}`).header('Host', DOMAIN).redirects(0);

const daysAgo = (days: number) => DateTime.utc().minus({ days });

const ids = (response: { body: () => { data: { id: string }[] } }) =>
  response.body().data.map((link) => link.id);

async function assertStatus(status: number, request: ReturnType<typeof send>) {
  let response = await request;

  response.assertStatus(status);
}

async function assertUsed(expected: number, quota: Promise<{ used: number }>) {
  let { used } = await quota;

  assert.strictEqual(used, expected);
}

test.group('Deleted links', (group) => {
  setup(group);

  test('a deleted link is hidden everywhere until it is restored', async ({ client }) => {
    let { user, account } = await createNewAccount();
    let kept = await createLink(user, account);
    let link = await createLink(user, account, 'https://example.com/back');

    await assertStatus(302, visit(client, link));
    await assertStatus(200, send(client, user, 'delete', `/${link.id}`));

    await assertStatus(404, visit(client, link));
    await assertStatus(404, send(client, user, 'get', `/${link.id}`));
    await assertStatus(404, send(client, user, 'get', `/${link.id}/visits`));
    await assertStatus(404, send(client, user, 'get', `/${link.id}/ownedBy`));
    await assertStatus(404, send(client, user, 'patch', `/${link.id}`));
    await assertStatus(404, send(client, user, 'delete', `/${link.id}`));

    let list = await send(client, user, 'get', '');

    assert.deepEqual(ids(list), [kept.id]);
    assert.strictEqual(list.body().meta.page.total, 1);

    let deleted = await send(client, user, 'get', '').qs({
      'filter[deleted]': 'true',
      sort: '-deletedAt',
      include: 'ownedBy,createdBy',
    });

    assert.deepEqual(ids(deleted), [link.id]);
    assert.strictEqual(deleted.body().meta.page.total, 1);
    assert.isString(deleted.body().data[0].attributes.deletedAt);

    let restored = await send(client, user, 'post', `/${link.id}/restore`);

    restored.assertStatus(200);
    assert.isNull(restored.body().data.attributes.deletedAt);

    let redirect = await visit(client, link);

    redirect.assertStatus(302);
    redirect.assertHeader('location', 'https://example.com/back');

    let visits = await send(client, user, 'get', `/${link.id}/visits`);

    assert.lengthOf(visits.body().data, 2, 'the visit from before the delete is still there');
  });

  test('restoring uses no quota', async ({ client }) => {
    let { user, account } = await createNewAccount();
    let link = await createLink(user, account);

    await send(client, user, 'delete', `/${link.id}`);
    await assertUsed(1, quotaForAccount(account));

    await send(client, user, 'post', `/${link.id}/restore`);
    await assertUsed(1, quotaForAccount(account));
  });

  test('edits of a deleted link still count against the quota', async ({ client }) => {
    let { user, account } = await createNewAccount();
    let link = await createLink(user, account);

    await LinkEdit.create({
      link_id: link.id,
      account_id: account.id,
      edited_by: user.id,
      previousOriginal: link.original,
    });
    await send(client, user, 'delete', `/${link.id}`);

    await assertUsed(1, editQuotaForAccount(account));
  });

  test('a link that is not deleted cannot be restored', async ({ client }) => {
    let { user, account } = await createNewAccount();
    let link = await createLink(user, account);

    await assertStatus(404, send(client, user, 'post', `/${link.id}/restore`));
  });

  test("another account's deleted link cannot be seen or restored", async ({ client }) => {
    let { user } = await createNewAccount();
    let other = await createNewAccount();
    let link = await createLink(other.user, other.account, { deletedAt: daysAgo(1) });

    await assertStatus(404, send(client, user, 'post', `/${link.id}/restore`));

    let deleted = await send(client, user, 'get', '').qs({ 'filter[deleted]': 'true' });

    assert.deepEqual(ids(deleted), []);
  });

  test("a member cannot restore another member's link", async ({ client }) => {
    let { user: admin, account } = await createNewAccount();
    let { user: member } = await createNewAccount();
    let link = await createLink(admin, account, { deletedAt: daysAgo(1) });

    await AccountMembership.ensure({ accountId: account.id, userId: member.id });

    let response = await send(client, member, 'post', `/${link.id}/restore`).qs({
      accountId: account.id,
    });

    response.assertStatus(403);
  });

  test('after 31 days, a link cannot be restored and is erased', async ({ client }) => {
    let { user, account } = await createNewAccount();
    let old = await createLink(user, account, { deletedAt: daysAgo(32) });
    let recent = await createLink(user, account, { deletedAt: daysAgo(30) });
    let kept = await createLink(user, account);

    for (let link of [old, recent, kept]) {
      await LinkVisit.create({ link_id: link.id, visitedAt: daysAgo(40) });
    }

    await assertStatus(404, send(client, user, 'post', `/${old.id}/restore`));

    await eraseOldDeletedLinks();

    let links = await Link.query()
      .withScopes((scopes) => scopes.withDeleted())
      .where('owned_by', account.id);
    let visits = await LinkVisit.query().whereIn('link_id', [old.id, recent.id, kept.id]);

    assert.sameMembers(
      links.map((link) => link.id),
      [recent.id, kept.id]
    );
    assert.sameMembers(
      visits.map((row) => row.link_id),
      [recent.id, kept.id]
    );
  });
});
