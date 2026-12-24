import { BaseSchema } from '@adonisjs/lucid/schema';

export default class extends BaseSchema {
  protected tableName = 'deleted_links';

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id').primary();

      table
        .uuid('account_id')
        .notNullable()
        .references('id')
        .inTable('accounts')
        .onDelete('CASCADE');

      table.timestamp('link_created_at').notNullable();
      table.integer('edits_this_month').notNullable();
      table.timestamp('deleted_at').notNullable();

      table.index(['account_id', 'link_created_at']);
      table.index(['account_id', 'deleted_at']);
    });
  }

  async down() {
    this.schema.dropTable(this.tableName);
  }
}
