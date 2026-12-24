import { test } from '@japa/runner';
import { assert } from 'chai';
import type { ApiClient } from '@japa/api-client';
import db from '@adonisjs/lucid/services/db';
import Account from '#models/account';
import CustomDomain from '#models/custom_domain';
import User from '#models/user';
import { glimdownOwner } from '#consts';
import AddShareDomain from '#database/migrations/1790000000005_add_share_domain_to_glimdown_account';
import GlimdownSeeder from '#database/seeders/glimdown_seeder';
import { createLink, createNewAccount } from '#tests/db';
import { setup } from '#tests/helpers';

const visit = (client: ApiClient, id: string, host: string) =>
  client.get(`/${id}`).headers({ Accept: 'text/html', Host: host }).redirects(0);

async function glimdownWithShareDomain() {
  await new GlimdownSeeder(db.connection()).run();
  await new AddShareDomain(db.connection(), 'add_share_domain', false).execUp();

  return {
    user: await User.findOrFail(glimdownOwner.id),
    account: await Account.findOrFail(glimdownOwner.id),
  };
}

test.group('share.glimdown.com', (group) => {
  setup(group);

  test('the migration gives the domain to the glimdown account', async () => {
    await glimdownWithShareDomain();

    const domain = await CustomDomain.findByOrFail({ hostname: 'share.glimdown.com' });

    assert.strictEqual(domain.account_id, glimdownOwner.id);
  });

  test('glimdown links without a domain resolve on both hosts', async ({ client }) => {
    const { user, account } = await glimdownWithShareDomain();
    const link = await createLink(user, account, 'https://limber.glimdown.com/edit');

    for (const host of ['share.glimdown.com', 'nvp.local']) {
      const response = await visit(client, link.id, host);

      response.assertStatus(302);
      response.assertHeader('location', 'https://limber.glimdown.com/edit');
    }
  });

  test('links of other accounts do not resolve on it', async ({ client }) => {
    await glimdownWithShareDomain();

    const { user, account } = await createNewAccount();
    const link = await createLink(user, account, 'https://emberjs.com');
    const response = await visit(client, link.id, 'share.glimdown.com');

    response.assertStatus(404);
  });

  test("glimdown links do not resolve on another account's domain", async ({ client }) => {
    const { user, account } = await glimdownWithShareDomain();
    const other = await createNewAccount();

    await CustomDomain.create({ account_id: other.account.id, hostname: 'other.example.com' });

    const link = await createLink(user, account, 'https://limber.glimdown.com/edit');
    const response = await visit(client, link.id, 'other.example.com');

    response.assertStatus(404);
  });

  test('the root is a 404', async ({ client }) => {
    const response = await client
      .get('/')
      .headers({ Accept: 'text/html', Host: 'share.glimdown.com' });

    response.assertStatus(404);
  });
});
