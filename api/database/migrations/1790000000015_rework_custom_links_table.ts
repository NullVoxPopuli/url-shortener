import { BaseSchema } from '@adonisjs/lucid/schema';

/**
 * `custom_links` was never used, so it is made again instead of altered:
 * SQLite cannot add required columns or foreign keys to a table.
 */
export default class extends BaseSchema {
  async up() {
    await this.refuseToLoseRows();

    this.schema.dropTable('custom_links');
    this.schema.createTable('custom_links', (table) => {
      table.increments('id').primary();

      // A link can have many names.
      table
        .uuid('link_id')
        .notNullable()
        .references('id')
        .inTable('links')
        .onDelete('CASCADE')
        .index();

      /**
       * Copied from the link, for the unique index. Neither changes on a
       * link. The account is part of it because a domain can move to
       * another account, where the former account must not hold names.
       */
      table.string('domain').notNullable();
      table
        .uuid('account_id')
        .notNullable()
        .references('id')
        .inTable('accounts')
        .onDelete('CASCADE');

      table.string('name', 128).notNullable();

      table.timestamp('created_at').notNullable();
      table.timestamp('updated_at').notNullable();

      table.unique(['domain', 'name', 'account_id']);
    });

    this.schema.alterTable('link_edits', (table) => {
      table.string('previous_path', 128).nullable();
    });
  }

  async down() {
    this.schema.alterTable('link_edits', (table) => {
      table.dropColumn('previous_path');
    });

    this.schema.dropTable('custom_links');
    this.schema.createTable('custom_links', (table) => {
      table.increments('id');
      table.string('name');
      table.uuid('link_id').notNullable();
      table.timestamp('created_at');
      table.timestamp('updated_at');
    });
  }

  async refuseToLoseRows() {
    let row = await this.db.from('custom_links').first();

    if (row) throw new Error('custom_links has rows. Move them before this migration.');
  }
}
