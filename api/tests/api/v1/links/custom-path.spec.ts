import { readdirSync } from 'node:fs';
import { test } from '@japa/runner';
import { assert } from 'chai';
import { DateTime } from 'luxon';
import type { ApiClient } from '@japa/api-client';
import app from '@adonisjs/core/services/app';
import type Account from '#models/account';
import type User from '#models/user';
import CustomDomain from '#models/custom_domain';
import CustomLink from '#models/custom_link';
import Link from '#models/link';
import LinkEdit from '#models/link_edit';
import { API_DOMAIN, DOMAIN } from '#start/env';
import { eraseOldDeletedLinks } from '#services/deleted_links';
import { overridePlan } from '#services/plan_override';
import { createLink, createNewAccount } from '#tests/db';
import { setup } from '#tests/helpers';

const URL = `http://${API_DOMAIN}/v1/links`;
const jsonHeaders = {
  Accept: 'application/vnd.api+json',
  'Content-Type': 'application/vnd.api+json',
};

const post = (client: ApiClient, user: User, attributes: Record<string, unknown>) =>
  client
    .post(URL)
    .json({
      data: { type: 'link', attributes: { original: 'https://emberjs.com/', ...attributes } },
    })
    .headers(jsonHeaders)
    .withGuard('web')
    .loginAs(user);

const patch = (client: ApiClient, user: User, id: string, attributes: Record<string, unknown>) =>
  client
    .patch(`${URL}/${id}`)
    .json({ data: { type: 'link', id, attributes } })
    .headers(jsonHeaders)
    .withGuard('web')
    .loginAs(user);

const visit = (client: ApiClient, host: string, path: string) =>
  client.get(`/${path}`).headers({ Accept: 'text/html', Host: host }).redirects(0);

const addDomain = (account: Account, hostname: string) =>
  CustomDomain.create({ account_id: account.id, hostname, verifiedAt: DateTime.utc() });

async function withDomain(plan: 'essentials' | 'pro' = 'pro') {
  let { user, account } = await createNewAccount();
  let domain = `${account.id.slice(0, 8)}.example.com`;

  await overridePlan(account, plan);
  await addDomain(account, domain);

  return { user, account, domain };
}

async function assertStatus(status: number, request: ReturnType<typeof visit>) {
  let response = await request;

  response.assertStatus(status);
}

async function assertLocation(location: string, request: ReturnType<typeof visit>) {
  let response = await request;

  response.assertHeader('location', location);
}

function assertPathError(
  response: { status(): number; body(): any },
  status: number,
  detail: string
) {
  assert.strictEqual(response.status(), status, JSON.stringify(response.body()));

  let [error] = response.body().errors;

  assert.include(error.detail, detail);
  assert.strictEqual(error.source.pointer, '/data/attributes/path');
}

test.group('Custom paths | create', (group) => {
  setup(group);

  test('the path and the generated code both redirect', async ({ client }) => {
    // Essentials has custom domains, but no edits.
    let { user, account, domain } = await withDomain('essentials');
    let response = await post(client, user, { domain, path: 'spring' });

    response.assertStatus(201);

    let { id, attributes } = response.body().data;

    assert.strictEqual(attributes.path, 'spring');
    assert.strictEqual(attributes.shortUrl, `https://${domain}/spring`);
    assert.lengthOf(await LinkEdit.query().where('account_id', account.id), 0);

    let link = await Link.findOrFail(id);

    for (let path of ['spring', link.encodedId, link.id]) {
      let redirect = await visit(client, domain, path);

      redirect.assertStatus(302);
      redirect.assertHeader('location', 'https://emberjs.com/');
      redirect.assertHeader('cache-control', 'no-store');
    }

    await link.refresh();
    assert.strictEqual(link.visits, 3);
  });

  test('a link without a path keeps its generated code', async ({ client }) => {
    let { user, domain } = await withDomain();

    for (let path of [undefined, null, '']) {
      let response = await post(client, user, { domain, path });
      let { id, attributes } = response.body().data;
      let { encodedId } = await Link.findOrFail(id);

      assert.isNull(attributes.path);
      assert.strictEqual(attributes.shortUrl, `https://${domain}/${encodedId}`);
    }
  });

  test('a path needs a custom domain', async ({ client }) => {
    let { user } = await withDomain();

    assertPathError(await post(client, user, { path: 'spring' }), 422, 'custom domains');
    await assertStatus(422, post(client, user, { path: 'spring', domain: DOMAIN }));
    await assertStatus(404, visit(client, DOMAIN, 'spring'));
  });

  test('an anonymous link cannot have a path', async ({ client }) => {
    let response = await client
      .post(URL)
      .json({
        data: { type: 'link', attributes: { original: 'https://glimdown.com/', path: 'spring' } },
      })
      .headers(jsonHeaders);

    assertPathError(response, 422, 'custom domains');
  });

  test('invalid and reserved paths are refused', async ({ client }) => {
    let { user, account, domain } = await withDomain();
    let link = await createLink(user, account);

    for (let path of ['a/b', '/spring', 'a b', 'a%20b', 'é', 'a?b', 'x'.repeat(129)]) {
      assertPathError(await post(client, user, { domain, path }), 422, 'one segment');
    }

    let inPublic = readdirSync(app.publicPath());

    assert.include(inPublic, 'favicon.ico');

    for (let path of ['.', '..', '.well-known', 'robots.txt', ...inPublic]) {
      assertPathError(await post(client, user, { domain, path }), 422, 'is reserved');
    }

    for (let path of [link.id, link.encodedId]) {
      assertPathError(await post(client, user, { domain, path }), 422, 'generated short code');
    }
  });

  test('the allowed characters and the longest path redirect', async ({ client }) => {
    let { user, domain } = await withDomain();

    for (let path of ['a', '2026', 'Az-0_9.~', 'x'.repeat(128)]) {
      await assertStatus(201, post(client, user, { domain, path }));
      await assertStatus(302, visit(client, domain, path));
    }
  });

  test('a path is unique on its domain, and case-sensitive', async ({ client }) => {
    let { user, account, domain } = await withDomain();
    let other = `other.${domain}`;

    await addDomain(account, other);

    await assertStatus(201, post(client, user, { domain, path: 'spring' }));
    assertPathError(await post(client, user, { domain, path: 'spring' }), 409, 'already used');

    await assertStatus(201, post(client, user, { domain, path: 'Spring' }));
    await assertStatus(201, post(client, user, { domain: other, path: 'spring' }));
    await assertStatus(404, visit(client, domain, 'SPRING'));
  });

  test('two requests at once cannot both get a path', async ({ client }) => {
    let { user, domain } = await withDomain();
    let responses = await Promise.all([
      post(client, user, { domain, path: 'race' }),
      post(client, user, { domain, path: 'race' }),
    ]);

    assert.sameMembers(
      responses.map((response) => response.status()),
      [201, 409]
    );
  });

  test('a name from custom_links keeps its link', async ({ client }) => {
    let { user, account, domain } = await withDomain();
    let old = await createLink(user, account, { domain, original: 'https://example.com/old' });

    // The table allows duplicates.
    await CustomLink.createMany([
      { name: 'docs', link_id: old.id },
      { name: 'docs', link_id: old.id },
    ]);

    assertPathError(await post(client, user, { domain, path: 'docs' }), 409, 'already used');
    await assertLocation('https://example.com/old', visit(client, domain, 'docs'));
  });
});

test.group('Custom paths | redirect', (group) => {
  setup(group);

  test('trailing slashes, percent-encoding, and query strings', async ({ client }) => {
    let { user, domain } = await withDomain();

    await post(client, user, { domain, path: 'spring' });

    for (let path of ['spring/', '%73pring', 'spring?utm_source=x']) {
      let response = await visit(client, domain, path);

      response.assertStatus(302);
      // The query string is not forwarded.
      response.assertHeader('location', 'https://emberjs.com/');
    }

    for (let path of ['a/spring', 'spring/a', 'a%2Fspring', 'spring%20']) {
      await assertStatus(404, visit(client, domain, path));
    }
  });

  test('the path stays on its own host', async ({ client }) => {
    let { user, domain } = await withDomain();
    let other = await withDomain();

    await post(client, user, { domain, path: 'spring' });

    await assertStatus(404, visit(client, other.domain, 'spring'));
    await assertStatus(404, visit(client, DOMAIN, 'spring'));
  });
});

test.group('Custom paths | edit', (group) => {
  setup(group);

  test('each change costs one edit and records the old path', async ({ client }) => {
    let { user, domain } = await withDomain();
    let created = await post(client, user, { domain, path: 'one' });
    let { id } = created.body().data;

    let changed = await patch(client, user, id, {
      path: 'two',
      original: 'https://example.com/new',
    });

    changed.assertStatus(200);
    assert.strictEqual(changed.body().data.attributes.shortUrl, `https://${domain}/two`);

    await assertStatus(404, visit(client, domain, 'one'));
    await assertLocation('https://example.com/new', visit(client, domain, 'two'));

    // No change, no edit
    await assertStatus(200, patch(client, user, id, { path: 'two' }));

    let cleared = await patch(client, user, id, { path: null });
    let { encodedId } = await Link.findOrFail(id);

    cleared.assertStatus(200);
    assert.isNull(cleared.body().data.attributes.path);
    assert.strictEqual(cleared.body().data.attributes.shortUrl, `https://${domain}/${encodedId}`);
    await assertStatus(404, visit(client, domain, 'two'));

    let edits = await LinkEdit.query().where('link_id', id).orderBy('id');

    assert.deepEqual(
      edits.map((edit) => edit.previousPath),
      ['one', 'two']
    );

    // A path that a link gave up is free.
    await assertStatus(201, post(client, user, { domain, path: 'two' }));
  });

  test('a taken path costs no edit and changes nothing', async ({ client }) => {
    let { user, domain } = await withDomain();

    await post(client, user, { domain, path: 'taken' });

    let created = await post(client, user, { domain, path: 'mine' });
    let { id } = created.body().data;
    let response = await patch(client, user, id, {
      path: 'taken',
      original: 'https://example.com/new',
    });

    assertPathError(response, 409, 'already used');
    assert.lengthOf(await LinkEdit.query().where('link_id', id), 0);

    let link = await Link.findOrFail(id);

    assert.strictEqual(link.path, 'mine');
    assert.strictEqual(link.original, 'https://emberjs.com/');
  });

  test('a link on the default domain cannot get a path', async ({ client }) => {
    let { user, account } = await withDomain();
    let link = await createLink(user, account);

    assertPathError(await patch(client, user, link.id, { path: 'spring' }), 422, 'custom domains');
    assertPathError(await patch(client, user, link.id, { path: 'a/b' }), 422, 'one segment');
  });

  test('a plan without edits → 402', async ({ client }) => {
    let { user, account, domain } = await withDomain('essentials');
    let link = await createLink(user, account, { domain });

    await assertStatus(402, patch(client, user, link.id, { path: 'spring' }));
  });

  test('a domain over the plan limit refuses a new path, not a clear', async ({ client }) => {
    let { user, account } = await withDomain();

    for (let name of ['two', 'three', 'four']) await addDomain(account, `${name}.${account.id}.io`);

    let link = await createLink(user, account, { domain: `four.${account.id}.io`, path: 'old' });

    await assertStatus(402, patch(client, user, link.id, { path: 'new' }));
    await assertStatus(200, patch(client, user, link.id, { path: null }));
  });

  test("a former account's links do not redirect or hold paths", async ({ client }) => {
    let { user, account, domain } = await withDomain();
    let next = await createNewAccount();
    let link = await createLink(user, account, {
      domain,
      path: 'spring',
      original: 'https://example.com/former',
    });

    await CustomLink.create({ name: 'legacy', link_id: link.id });
    await assertLocation('https://example.com/former', visit(client, domain, 'spring'));

    await overridePlan(next.account, 'pro');
    await CustomDomain.query().where('hostname', domain).update({ account_id: next.account.id });

    for (let path of ['spring', 'legacy', link.encodedId]) {
      await assertStatus(404, visit(client, domain, path));

      // Plans without a domain limit had no check at all.
      await account.merge({ isInternal: true }).save();
      await assertStatus(404, visit(client, domain, path));
      await account.merge({ isInternal: false }).save();
    }

    await assertStatus(422, patch(client, user, link.id, { path: 'login' }));

    for (let path of ['spring', 'legacy']) {
      await assertStatus(201, post(client, next.user, { domain, path }));
      await assertLocation('https://emberjs.com/', visit(client, domain, path));
    }
  });
});

test.group('Custom paths | deleted and expired links', (group) => {
  setup(group);

  test('a deleted link keeps its path until it is erased', async ({ client }) => {
    let { user, domain } = await withDomain();
    let created = await post(client, user, { domain, path: 'spring' });
    let { id } = created.body().data;
    let send = (method: 'delete' | 'post', path: string) =>
      client[method](`${URL}/${path}`).headers(jsonHeaders).withGuard('web').loginAs(user);

    await assertStatus(200, send('delete', id));
    await assertStatus(404, visit(client, domain, 'spring'));
    assertPathError(await post(client, user, { domain, path: 'spring' }), 409, 'deleted link');

    let restored = await send('post', `${id}/restore`);

    restored.assertStatus(200);
    assert.strictEqual(restored.body().data.attributes.path, 'spring');
    await assertStatus(302, visit(client, domain, 'spring'));

    await Link.query()
      .where('id', id)
      .update({ deleted_at: DateTime.utc().minus({ days: 32 }).toSQL({ includeOffset: false }) });
    await eraseOldDeletedLinks();

    await assertStatus(201, post(client, user, { domain, path: 'spring' }));
  });

  test('an expired link keeps its path', async ({ client }) => {
    let { user, account, domain } = await withDomain();

    await createLink(user, account, {
      domain,
      path: 'spring',
      expiresAt: DateTime.utc().minus({ days: 1 }),
    });

    await assertStatus(404, visit(client, domain, 'spring'));
    assertPathError(await post(client, user, { domain, path: 'spring' }), 409, 'already used');
  });
});
