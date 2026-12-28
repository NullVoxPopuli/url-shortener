import { BaseSchema } from '@adonisjs/lucid/schema';

export default class extends BaseSchema {
  async up() {
    this.schema.alterTable('links', (table) => {
      table.text('ios_url').nullable();
      table.text('android_url').nullable();
    });

    this.schema.alterTable('link_edits', (table) => {
      table.text('previous_ios_url').nullable();
      table.text('previous_android_url').nullable();
    });
  }

  async down() {
    this.schema.alterTable('link_edits', (table) => {
      table.dropColumn('previous_ios_url');
      table.dropColumn('previous_android_url');
    });

    this.schema.alterTable('links', (table) => {
      table.dropColumn('ios_url');
      table.dropColumn('android_url');
    });
  }
}
