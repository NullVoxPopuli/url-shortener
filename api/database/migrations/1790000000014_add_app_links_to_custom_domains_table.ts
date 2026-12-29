import { BaseSchema } from '@adonisjs/lucid/schema';

export default class extends BaseSchema {
  protected tableName = 'custom_domains';

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      // JSON lists, always read and written whole
      table.text('ios_app_ids').nullable();
      table.text('android_apps').nullable();
    });
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('ios_app_ids');
      table.dropColumn('android_apps');
    });
  }
}
