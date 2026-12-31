import { test } from '@japa/runner';
import { assert } from 'chai';
import type { ApiClient } from '@japa/api-client';
import Link from '#models/link';
import LinkEdit from '#models/link_edit';
import type User from '#models/user';
import { overridePlan } from '#services/plan_override';
import { API_DOMAIN } from '#start/env';
import { createLink, createNewAccount } from '#tests/db';
import { setup } from '#tests/helpers';
import { clientFor } from '#tests/jsonapi';

const ENDPOINT = `http://${API_DOMAIN}/api/v1/links`;

const PREVIEW = {
  previewTitle: 'Spring sale',
  previewDescription: 'Half off',
  previewImageUrl: 'https://example.com/sale.png',
};

const send = (client: ApiClient, user: User, attributes: Record<string, unknown>, id?: string) =>
  (id ? client.patch(`${ENDPOINT}/${id}`) : client.post(ENDPOINT))
    .json({ data: { type: 'link', ...(id ? { id } : {}), attributes } })
    .header('Accept', 'application/vnd.api+json')
    .header('Content-Type', 'application/vnd.api+json')
    .withGuard('web')
    .loginAs(user);

async function accountOn(plan: string) {
  let { user, account } = await createNewAccount();

  await overridePlan(account, plan);

  return { user, account };
}

const editsOf = (link: Link) => LinkEdit.query().where('link_id', link.id).orderBy('id');

test.group('Social previews on links', (group) => {
  setup(group);

  for (let plan of ['pro', 'vast', 'internal']) {
    test(`${plan} can create a link with a preview, without an edit`, async ({ client }) => {
      let { user } = await accountOn(plan);
      let response = await send(client, user, { original: 'https://example.com', ...PREVIEW });

      response.assertStatus(201);
      assert.include(response.body().data.attributes, PREVIEW);

      let link = await Link.findOrFail(response.body().data.id);
      assert.lengthOf(await editsOf(link), 0);
    });
  }

  for (let plan of ['none', 'base', 'essentials']) {
    test(`${plan} cannot create a link with a preview → 402`, async ({ client }) => {
      let { user, account } = await accountOn(plan);
      let response = await send(client, user, {
        original: 'https://example.com',
        previewTitle: 'Hi',
      });

      response.assertStatus(402);
      assert.include(response.body().errors[0].detail, 'Social previews');
      assert.lengthOf(await Link.query().where('owned_by', account.id), 0);
    });

    test(`${plan} can create a link with empty preview fields`, async ({ client }) => {
      let { user } = await accountOn(plan);
      let response = await send(client, user, {
        original: 'https://example.com',
        previewTitle: '',
        previewDescription: null,
      });

      response.assertStatus(201);
      assert.isNull(response.body().data.attributes.previewTitle);
    });

    test(`${plan} cannot set a preview → 402`, async ({ client }) => {
      let { user, account } = await accountOn(plan);
      let link = await createLink(user, account);

      let response = await send(client, user, PREVIEW, link.id);
      response.assertStatus(402);

      let unchanged = await Link.findOrFail(link.id);
      assert.isNull(unchanged.previewTitle);
      assert.lengthOf(await editsOf(link), 0);
    });
  }

  test('an anonymous glimdown link with a preview → 401', async ({ client }) => {
    let response = await clientFor(client, ENDPOINT).post({
      data: { type: 'link', attributes: { original: 'https://glimdown.com', ...PREVIEW } },
    });

    response.assertStatus(401);
  });

  test('several fields cost one edit, which records the previous values', async ({ client }) => {
    let { user, account } = await accountOn('pro');
    let link = await createLink(user, account, PREVIEW);

    let response = await send(
      client,
      user,
      { previewTitle: ' New ', previewDescription: '', previewImageUrl: null },
      link.id
    );

    response.assertStatus(200);
    assert.include(response.body().data.attributes, {
      previewTitle: 'New',
      previewDescription: null,
      previewImageUrl: null,
    });

    let edits = await editsOf(link);
    assert.lengthOf(edits, 1);
    assert.strictEqual(edits[0].previousPreviewTitle, PREVIEW.previewTitle);
    assert.strictEqual(edits[0].previousPreviewDescription, PREVIEW.previewDescription);
    assert.strictEqual(edits[0].previousPreviewImageUrl, PREVIEW.previewImageUrl);
  });

  test('the same values cost no edit', async ({ client }) => {
    let { user, account } = await accountOn('pro');
    let link = await createLink(user, account, PREVIEW);

    let response = await send(client, user, PREVIEW, link.id);

    response.assertStatus(200);
    assert.lengthOf(await editsOf(link), 0);
  });

  test('invalid values → 422, on create and on update', async ({ client }) => {
    let { user, account } = await accountOn('pro');
    let link = await createLink(user, account);

    for (let invalid of [
      { previewTitle: 'a'.repeat(201) },
      { previewDescription: 'a'.repeat(501) },
      { previewImageUrl: 'http://example.com/a.png' },
    ]) {
      let created = await send(client, user, { original: 'https://example.com', ...invalid });

      created.assertStatus(422);

      let updated = await send(client, user, invalid, link.id);

      updated.assertStatus(422);
    }

    assert.lengthOf(await editsOf(link), 0);
  });
});
