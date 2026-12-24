import { BaseSchema } from '@adonisjs/lucid/schema';

export default class extends BaseSchema {
  protected tableName = 'custom_domains';

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.timestamp('dns_verified_at').nullable();
    });

    this.defer(async (db) => {
      await db.from(this.tableName).update({ dns_verified_at: db.raw('verified_at') });
    });
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('dns_verified_at');
    });
  }
}
