import { BaseSchema } from '@adonisjs/lucid/schema';

export default class extends BaseSchema {
  async up() {
    this.schema.alterTable('links', (table) => {
      // null = only the generated code
      table.string('path', 128).nullable();

      // Rows without a path do not conflict, because nulls are distinct.
      table.unique(['domain', 'path']);
    });

    this.schema.alterTable('link_edits', (table) => {
      table.string('previous_path', 128).nullable();
    });
  }

  async down() {
    this.schema.alterTable('link_edits', (table) => {
      table.dropColumn('previous_path');
    });

    this.schema.alterTable('links', (table) => {
      table.dropUnique(['domain', 'path']);
      table.dropColumn('path');
    });
  }
}
