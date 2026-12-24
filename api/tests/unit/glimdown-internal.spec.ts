import { test } from '@japa/runner';
import { assert } from 'chai';
import db from '@adonisjs/lucid/services/db';
import Account from '#models/account';
import { glimdownOwner } from '#consts';
import { planFor } from '#services/plans';
import MarkGlimdownInternal from '#database/migrations/1790000000004_mark_glimdown_account_as_internal';
import GlimdownSeeder from '#database/seeders/glimdown_seeder';
import { createNewAccount } from '#tests/db';

async function glimdownWithoutInternalFlag() {
  await Account.updateOrCreate(
    { id: glimdownOwner.id },
    { name: glimdownOwner.name, admin_id: glimdownOwner.id }
  );
  await db.from('accounts').where('id', glimdownOwner.id).update({ is_internal: null });

  const account = await Account.findOrFail(glimdownOwner.id);

  assert.strictEqual(planFor(account).key, 'none');

  return account;
}

test.group('glimdown is internal', () => {
  test('the migration gives only glimdown the internal plan', async () => {
    const glimdown = await glimdownWithoutInternalFlag();
    const { account: other } = await createNewAccount();

    await new MarkGlimdownInternal(db.connection(), 'mark_glimdown', false).execUp();
    await glimdown.refresh();
    await other.refresh();

    assert.strictEqual(planFor(glimdown).key, 'internal');
    assert.strictEqual(planFor(other).key, 'none');
  });

  test('the seeder gives an existing glimdown account the internal plan', async () => {
    const glimdown = await glimdownWithoutInternalFlag();

    await new GlimdownSeeder(db.connection()).run();
    await glimdown.refresh();

    assert.strictEqual(planFor(glimdown).key, 'internal');
  });
});
