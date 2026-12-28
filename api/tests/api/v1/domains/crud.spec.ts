import { test } from '@japa/runner';
import { DateTime } from 'luxon';
import { assert } from 'chai';
import type { ApiClient } from '@japa/api-client';
import type User from '#models/user';
import CustomLink from '#models/custom_link';
import CustomDomain from '#models/custom_domain';
import { API_DOMAIN } from '#start/env';
import { createLink, createNewAccount } from '#tests/db';
import { setup } from '#tests/helpers';
import { doc, linkDoc } from '#tests/jsonapi';
import { overridePlan } from '#services/plan_override';

const jsonHeaders = {
  Accept: 'application/vnd.api+json',
  'Content-Type': 'application/vnd.api+json',
};

const addDomain = (client: ApiClient, user: User, hostname: string) =>
  client
    .post(`http://${API_DOMAIN}/v1/domains`)
    .json(doc('custom-domain', { hostname }))
    .headers(jsonHeaders)
    .withGuard('web')
    .loginAs(user);

const postLink = (client: ApiClient, user: User, body: Record<string, unknown>) =>
  client
    .post(`http://${API_DOMAIN}/v1/links`)
    .json(linkDoc(body))
    .headers(jsonHeaders)
    .withGuard('web')
    .loginAs(user);

test.group('Custom domains', (group) => {
  setup(group);

  test('plans without custom domains → 402', async ({ client }) => {
    const { user } = await createNewAccount();

    const response = await addDomain(client, user, 'links.example.com');

    response.assertStatus(402);
    assert.strictEqual(response.body().errors[0].title, 'Custom domain limit reached');
  });

  test('hobby plan can add up to 2 domains', async ({ client }) => {
    const { user, account } = await createNewAccount();

    await overridePlan(account, 'essentials');

    const first = await addDomain(client, user, 'go.example.com');

    first.assertStatus(201);
    assert.strictEqual(first.body().data.attributes.hostname, 'go.example.com');

    const second = await addDomain(client, user, 'l.example.org');
    const third = await addDomain(client, user, 'three.example.io');

    second.assertStatus(201);
    third.assertStatus(402);
  });

  test('invalid + reserved hostnames are rejected', async ({ client }) => {
    const { user, account } = await createNewAccount();

    await overridePlan(account, 'essentials');

    for (const hostname of [
      'not a hostname',
      'https://example.com',
      'nvp.local',
      'sub.nvp.local',
    ]) {
      const response = await addDomain(client, user, hostname);

      response.assertStatus(422);
    }
  });

  test('hostnames are globally unique', async ({ client }) => {
    const a = await createNewAccount();
    const b = await createNewAccount();

    await overridePlan(a.account, 'essentials');
    await overridePlan(b.account, 'essentials');

    const first = await addDomain(client, a.user, 'taken.example.com');
    const duplicate = await addDomain(client, b.user, 'taken.example.com');

    first.assertStatus(201);
    duplicate.assertStatus(422);
  });

  test('an unverified claim is released to another account after a week', async ({ client }) => {
    const squatter = await createNewAccount();
    const owner = await createNewAccount();

    await overridePlan(owner.account, 'essentials');

    const claim = await CustomDomain.create({
      account_id: squatter.account.id,
      hostname: 'claimed.example.com',
      createdAt: DateTime.utc().minus({ days: 6 }),
    });

    const early = await addDomain(client, owner.user, 'claimed.example.com');

    early.assertStatus(422);

    await claim.merge({ createdAt: DateTime.utc().minus({ days: 8 }) }).save();

    const late = await addDomain(client, owner.user, 'claimed.example.com');

    late.assertStatus(201);
    assert.isNull(await CustomDomain.find(claim.id));
    assert.notInclude(late.body().data.attributes.cnameTarget, claim.cnameLabel);
  });

  test('a verified claim is never released', async ({ client }) => {
    const holder = await createNewAccount();
    const other = await createNewAccount();

    await overridePlan(other.account, 'essentials');
    await CustomDomain.create({
      account_id: holder.account.id,
      hostname: 'kept.example.com',
      createdAt: DateTime.utc().minus({ years: 1 }),
      verifiedAt: DateTime.utc().minus({ years: 1 }),
    });

    const response = await addDomain(client, other.user, 'kept.example.com');

    response.assertStatus(422);
  });

  test('links can be created on an owned domain; shortUrl reflects it', async ({ client }) => {
    const { user, account } = await createNewAccount();

    await overridePlan(account, 'essentials');

    const added = await addDomain(client, user, 'creation.example.com');

    added.assertStatus(201);

    const early = await postLink(client, user, {
      originalUrl: 'https://emberjs.com',
      domain: 'creation.example.com',
    });

    early.assertStatus(201);
    assert.isFalse(early.body().data.attributes.isDomainReady);

    await CustomDomain.query()
      .where('hostname', 'creation.example.com')
      .update({ verified_at: DateTime.utc().toSQL({ includeOffset: false }) });

    const response = await postLink(client, user, {
      originalUrl: 'https://emberjs.com',
      domain: 'creation.example.com',
    });

    assert.strictEqual(response.status(), 201, JSON.stringify(response.body()));

    const attributes = response.body().data.attributes;

    assert.strictEqual(attributes.domain, 'creation.example.com');
    assert.isTrue(attributes.isDomainReady);
    assert.ok(attributes.shortUrl.startsWith('https://creation.example.com/'));
  });

  test('links cannot be created on domains the account does not own', async ({ client }) => {
    const { user, account } = await createNewAccount();

    await overridePlan(account, 'essentials');

    const response = await postLink(client, user, {
      originalUrl: 'https://emberjs.com',
      domain: 'not-mine.example.com',
    });

    response.assertStatus(422);
  });

  test('the CNAME target has the account name, a number, and a random part', async ({ client }) => {
    const { user, account } = await createNewAccount({ account: { name: "Zoë's Team" } });

    await overridePlan(account, 'essentials');

    const first = await addDomain(client, user, 'one.targets.example.com');
    const second = await addDomain(client, user, 'two.targets.example.com');

    assert.match(
      first.body().data.attributes.cnameTarget,
      /^zoes-team1-[0-9a-f]{8}\.domains\.nvp\.local$/
    );
    assert.match(second.body().data.attributes.cnameTarget, /^zoes-team2-/);
    assert.isFalse(first.body().data.attributes.isVerified);
  });

  test('a target is not used again after a removal', async ({ client }) => {
    const { user, account } = await createNewAccount({ account: { name: 'reuse' } });

    await overridePlan(account, 'essentials');

    const add = () => addDomain(client, user, 'reuse.example.com');
    const before = await add();

    await client
      .delete(`http://${API_DOMAIN}/v1/domains/${before.body().data.id}`)
      .headers(jsonHeaders)
      .withGuard('web')
      .loginAs(user);

    const after = await add();

    after.assertStatus(201);
    assert.notStrictEqual(
      after.body().data.attributes.cnameTarget,
      before.body().data.attributes.cnameTarget
    );
  });

  test('a domain without the CNAME record stays unverified', async ({ client }) => {
    const { user, account } = await createNewAccount();
    const outsider = await createNewAccount();

    await overridePlan(account, 'essentials');

    const created = await addDomain(client, user, 'no-record.invalid');
    const id = created.body().data.id;
    const verify = (as: User) =>
      client
        .post(`http://${API_DOMAIN}/v1/domains/${id}/verify`)
        .headers(jsonHeaders)
        .withGuard('web')
        .loginAs(as);

    const foreign = await verify(outsider.user);
    const own = await verify(user);

    foreign.assertStatus(404);
    own.assertStatus(200);
    assert.isFalse(own.body().data.attributes.isDnsVerified);
    assert.isFalse(own.body().data.attributes.isVerified);
    const domain = await CustomDomain.findOrFail(id);

    assert.isNull(domain.verifiedAt);
  });

  test('checking a verified domain keeps it verified', async ({ client }) => {
    const { user, account } = await createNewAccount();

    await overridePlan(account, 'essentials');

    const domain = await CustomDomain.create({
      account_id: account.id,
      hostname: 'verified.invalid',
      verifiedAt: DateTime.utc(),
    });
    const response = await client
      .post(`http://${API_DOMAIN}/v1/domains/${domain.id}/verify`)
      .headers(jsonHeaders)
      .withGuard('web')
      .loginAs(user);

    response.assertStatus(200);
    assert.isTrue(response.body().data.attributes.isVerified);
  });

  test('deleting a domain is admin + account scoped', async ({ client }) => {
    const { user, account } = await createNewAccount();
    const outsider = await createNewAccount();

    await overridePlan(account, 'essentials');

    const created = await addDomain(client, user, 'mine.example.com');
    const id = created.body().data.id;

    const foreign = await client
      .delete(`http://${API_DOMAIN}/v1/domains/${id}`)
      .headers(jsonHeaders)
      .withGuard('web')
      .loginAs(outsider.user);

    foreign.assertStatus(404);
    assert.isNotNull(await CustomDomain.find(id), 'foreign deletes do not delete');

    const own = await client
      .delete(`http://${API_DOMAIN}/v1/domains/${id}`)
      .headers(jsonHeaders)
      .withGuard('web')
      .loginAs(user);

    own.assertStatus(200);
    assert.isNull(await CustomDomain.find(id));
  });

  test('redirects are scoped by host', async ({ client }) => {
    const { user, account } = await createNewAccount();

    await overridePlan(account, 'essentials');
    await addDomain(client, user, 'redirects.example.com');

    const onCustom = await createLink(user, account, {
      original: 'https://emberjs.com/custom',
      domain: 'redirects.example.com',
    });
    const onDefault = await createLink(user, account, 'https://emberjs.com/default');

    // custom-domain host resolves its own link
    const hit = await client
      .get(`/${onCustom.id}`)
      .headers({ Accept: 'text/html', Host: 'redirects.example.com' })
      .redirects(0);

    hit.assertStatus(302);
    hit.assertHeader('location', 'https://emberjs.com/custom');

    // ...but not a default-domain link
    const miss = await client
      .get(`/${onDefault.id}`)
      .headers({ Accept: 'text/html', Host: 'redirects.example.com' })
      .redirects(0);

    miss.assertStatus(404);

    // and the default domain does not serve custom-domain links
    const crossed = await client
      .get(`/${onCustom.id}`)
      .headers({ Accept: 'text/html', Host: 'nvp.local' })
      .redirects(0);

    crossed.assertStatus(404);
  });

  test('custom link names are scoped by host', async ({ client }) => {
    const { user, account } = await createNewAccount();

    await overridePlan(account, 'essentials');
    await addDomain(client, user, 'names.example.com');

    const onCustom = await createLink(user, account, {
      original: 'https://emberjs.com/custom',
      domain: 'names.example.com',
    });
    const onDefault = await createLink(user, account, 'https://emberjs.com/default');

    await CustomLink.createMany([
      { name: 'docs', link_id: onCustom.id },
      { name: 'docs', link_id: onDefault.id },
      { name: 'private', link_id: onCustom.id },
    ]);

    const visit = (name: string, host: string) =>
      client.get(`/${name}`).headers({ Accept: 'text/html', Host: host }).redirects(0);

    const custom = await visit('docs', 'names.example.com');
    const fallback = await visit('docs', 'nvp.local');
    const crossed = await visit('private', 'nvp.local');

    custom.assertHeader('location', 'https://emberjs.com/custom');
    fallback.assertHeader('location', 'https://emberjs.com/default');
    crossed.assertStatus(404);
  });
});
