import { BaseSchema } from '@adonisjs/lucid/schema';

export default class extends BaseSchema {
  protected tableName = 'custom_domains';

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.timestamp('verified_at').nullable();
    });

    // share.glimdown.com already serves links, and its CNAME predates the id-based target.
    this.defer(async (db) => {
      await db.from(this.tableName).update({ verified_at: db.raw('CURRENT_TIMESTAMP') });
    });
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('verified_at');
    });
  }
}
