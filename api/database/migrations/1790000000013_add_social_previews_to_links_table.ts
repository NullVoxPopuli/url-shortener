import { BaseSchema } from '@adonisjs/lucid/schema';

export default class extends BaseSchema {
  async up() {
    this.schema.alterTable('links', (table) => {
      table.text('preview_title').nullable();
      table.text('preview_description').nullable();
      table.text('preview_image_url').nullable();
    });

    this.schema.alterTable('link_edits', (table) => {
      table.text('previous_preview_title').nullable();
      table.text('previous_preview_description').nullable();
      table.text('previous_preview_image_url').nullable();
    });
  }

  async down() {
    this.schema.alterTable('link_edits', (table) => {
      table.dropColumn('previous_preview_title');
      table.dropColumn('previous_preview_description');
      table.dropColumn('previous_preview_image_url');
    });

    this.schema.alterTable('links', (table) => {
      table.dropColumn('preview_title');
      table.dropColumn('preview_description');
      table.dropColumn('preview_image_url');
    });
  }
}
