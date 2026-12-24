import { BaseSchema } from '@adonisjs/lucid/schema';

export default class extends BaseSchema {
  protected tableName = 'custom_domains';

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.string('cname_label').nullable().unique();
    });

    // Existing domains keep the target that their DNS already uses.
    this.defer(async (db) => {
      await db
        .from(this.tableName)
        .where('hostname', 'share.glimdown.com')
        .update({ cname_label: 'share' });
      await db
        .from(this.tableName)
        .whereNull('cname_label')
        .update({ cname_label: db.raw('cast(id as varchar(255))') });
    });
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropUnique(['cname_label']);
      table.dropColumn('cname_label');
    });
  }
}
