import { BaseSchema } from '@adonisjs/lucid/schema';
import { glimdownOwner } from '#consts';

const hostname = 'share.glimdown.com';

export default class extends BaseSchema {
  async up() {
    this.defer(async (db) => {
      // A fresh database has no glimdown account until the seeder runs.
      const glimdown = await db.from('accounts').where('id', glimdownOwner.id).first();

      if (!glimdown) return;

      await db
        .insertQuery()
        .table('custom_domains')
        .insert({
          account_id: glimdownOwner.id,
          hostname,
          created_at: db.raw('CURRENT_TIMESTAMP'),
        })
        .onConflict('hostname')
        .merge(['account_id']);
    });
  }

  async down() {
    this.defer(async (db) => {
      await db.from('custom_domains').where({ account_id: glimdownOwner.id, hostname }).delete();
    });
  }
}
