import { BaseSchema } from '@adonisjs/lucid/schema';
import { glimdownOwner } from '#consts';

export default class extends BaseSchema {
  async up() {
    this.defer(async (db) => {
      await db.from('accounts').where('id', glimdownOwner.id).update({ is_internal: true });
    });
  }

  // The previous value is unknown, and glimdown is always internal.
  async down() {}
}
